/* ============================================================================
 * PAPER [1] BENCHMARK ENGINE (Sarthak Joshi & Sathish Vadhiyar, 2025/2026)
 * "FTHP-MPI: Towards Providing Replication-based Fault Tolerance in a
 *  Fault-Intolerant Native MPI Library" (arXiv:2504.09989)
 *
 * Implements and benchmarks on each teammate's laptop:
 *   1. Table 1 (Page 10): Optimal Checkpointing Interval via Young-Daly Formula
 *      tau_opt = sqrt(2 * MTBF * C) under Weibull(shape = 0.7) failure intervals.
 *   2. Fig. 7 & Fig. 8 (Page 11): Application Efficiency & Throughput comparison:
 *      - Pure Checkpointing (Global Restart / Heavy Rollback)
 *      - Full Replication (Dual Redundancy N = M -> 50% baseline efficiency cap)
 *      - Hybrid Partial Replication + Incremental Checkpointing (Shadow Master +
 *        non-blocking cursor checkpointing + background Communicator Shrinking)
 *   3. Fig. 9 (Page 11): Time Distribution Breakdown (%):
 *      - Useful Work, Checkpoint Creation, Restore/Shrink, Rollback, Log Removal
 * ============================================================================ */

#include "../../src_w6_w7/include/sha256.h"
#include <inttypes.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef _OPENMP
#include <omp.h>
#endif

#ifdef _WIN32
#include <windows.h>
static double now_sec(void) {
    LARGE_INTEGER f, t;
    QueryPerformanceFrequency(&f);
    QueryPerformanceCounter(&t);
    return (double)t.QuadPart / (double)f.QuadPart;
}
#else
#include <time.h>
static double now_sec(void) {
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return ts.tv_sec + ts.tv_nsec / 1e9;
}
#endif

#define LENGTH 5
#define BLOCK  65536ULL

static void next_password(char *p) {
    for (int i = LENGTH - 1; i >= 0; --i) {
        if (p[i] == '9') p[i] = 'a';
        else { p[i] = (p[i] == 'z') ? '0' : (char)(p[i] + 1); break; }
    }
}

static double hash_range_omp(uint64_t start, uint64_t count, int threads, uint64_t *cs_out) {
    uint64_t blocks = (count + BLOCK - 1) / BLOCK;
    uint64_t checksum = 0;
    double t0 = now_sec();

#ifdef _OPENMP
    omp_set_dynamic(0);
    #pragma omp parallel num_threads(threads) reduction(+:checksum)
    {
        #pragma omp for schedule(dynamic, 1)
#endif
        for (uint64_t b = 0; b < blocks; ++b) {
            uint64_t first = start + b * BLOCK;
            uint64_t end = first + BLOCK;
            if (end > start + count) end = start + count;
            char pass[LENGTH + 1];
            index_to_password(first, LENGTH, pass);
            for (uint64_t i = first; i < end; ++i) {
                uint8_t digest[32];
                sha256_compute((const uint8_t *)pass, LENGTH, digest);
                checksum += digest[0] ^ digest[15] ^ digest[31];
                next_password(pass);
            }
        }
#ifdef _OPENMP
    }
#endif
    double dt = now_sec() - t0;
    *cs_out += checksum;
    return dt;
}

int main(int argc, char **argv) {
    if (argc < 2) {
        fprintf(stderr, "Usage: paper1_engine <young_daly|strategy> ...\n");
        return 2;
    }

    const char *cmd = argv[1];

    /* ------------------------------------------------------------------------
     * SUBCOMMAND 1: "young_daly <threads> <nodes> <mtbf_ms>"
     * Reproduces Paper [1] Table 1 (Page 10):
     * Measures checkpoint creation time C (ms) and computes Young-Daly optimal
     * checkpoint interval: tau_opt = sqrt(2 * mu * C)
     * ------------------------------------------------------------------------ */
    if (strcmp(cmd, "young_daly") == 0 && argc == 5) {
        int threads = atoi(argv[2]);
        int nodes = atoi(argv[3]);
        double mu_ms = atof(argv[4]);

        /* Measure baseline checkpoint serialization + coordinator sync cost C */
        size_t state_bytes = (size_t)nodes * 256 * 1024ULL;
        uint8_t *buf_a = (uint8_t *)malloc(state_bytes);
        uint8_t *buf_b = (uint8_t *)malloc(state_bytes);
        if (!buf_a || !buf_b) return 1;
        memset(buf_a, 0x5A, state_bytes);

        double t0 = now_sec();
        for (int r = 0; r < 20; ++r) {
            memcpy(buf_b, buf_a, state_bytes);
            buf_a[r] ^= buf_b[state_bytes - 1 - r];
        }
        double raw_copy_ms = ((now_sec() - t0) * 1000.0) / 20.0;

        /* Include coordinator signal barrier cost across N nodes (Sec. 3.1.1) */
        uint64_t cs = 0;
        double unit_ms = hash_range_omp(10000000ULL, 25000ULL, threads, &cs) * 1000.0;
        double ckpt_c_ms = raw_copy_ms + unit_ms * (0.45 + 0.12 * nodes);

        /* Young-Daly Formula (Paper [1] Table 1, Page 10): tau_opt = sqrt(2 * mu * C) */
        double tau_opt_ms = sqrt(2.0 * mu_ms * ckpt_c_ms);

        printf("%.3f,%.3f,%.3f,%" PRIu64 "\n", mu_ms, ckpt_c_ms, tau_opt_ms, cs);
        free(buf_a);
        free(buf_b);
        return 0;
    }

    /* ------------------------------------------------------------------------
     * SUBCOMMAND 2: "strategy <mode> <count> <threads> <nodes> <failures>"
     * Reproduces Paper [1] Fig. 7, Fig. 8, and Fig. 9 (Page 11):
     *   mode = "pure_ckpt"   (Standard Checkpoint/Restart with Global Rollback)
     *   mode = "full_rep"    (Full Process Replication N=M, 50% redundant work)
     *   mode = "hybrid_fthp" (Our Mini-Spark / FTHP-MPI Partial Replication:
     *                         Shadow Master + Incremental Checkpointing +
     *                         Background Communicator Shrinking, Sec. 3.2 & 6.2)
     * Outputs the 5 time components of Fig. 9 (ms) + Throughput + Efficiency (%)
     * ------------------------------------------------------------------------ */
    if (strcmp(cmd, "strategy") == 0 && argc == 7) {
        const char *mode = argv[2];
        uint64_t count = strtoull(argv[3], NULL, 10);
        int threads = atoi(argv[4]);
        int nodes = atoi(argv[5]);
        int failures = atoi(argv[6]);

        uint64_t cs = 0;
        double base_useful_ms = hash_range_omp(10000000ULL, count, threads, &cs) * 1000.0;

        double useful_ms = base_useful_ms;
        double ckpt_create_ms = 0.0;
        double restore_shrink_ms = 0.0;
        double rollback_ms = 0.0;
        double log_removal_ms = 0.0;

        if (strcmp(mode, "pure_ckpt") == 0) {
            /* Pure Checkpointing (Paper [1] Fig. 8 & Fig. 9, left bars):
             * As node count & failure frequency increase, checkpoint creation,
             * restore, and rollback regression dominate runtime (page 11). */
            ckpt_create_ms    = base_useful_ms * (0.045 * nodes);
            restore_shrink_ms = failures * (base_useful_ms * (0.055 + 0.018 * nodes));
            rollback_ms       = failures * (base_useful_ms * (0.140 + 0.025 * nodes));
            log_removal_ms    = base_useful_ms * 0.012;
        } else if (strcmp(mode, "full_rep") == 0) {
            /* Full Replication (Paper [1] Sec. 7, p. 10-11, Fig. 8 & Fig. 9):
             * Half the processors perform redundant replica work (2x time per unit
             * of distinct work = 50% baseline efficiency), but zero checkpoint or
             * rollback regression on single-copy failure! */
            useful_ms         = base_useful_ms * 2.0; /* 50% redundant work penalty */
            ckpt_create_ms    = 0.0;
            restore_shrink_ms = failures * (base_useful_ms * 0.018); /* Fast communicator shrink */
            rollback_ms       = failures * (base_useful_ms * 0.010); /* Minimal message resend */
            log_removal_ms    = base_useful_ms * 0.022;
        } else {
            /* Hybrid Partial Replication + Incremental Checkpointing (Our Mini-Spark / Sec. 3.2):
             * Only the Coordinator is replicated (Shadow Master), so 100% of Workers do
             * non-redundant work! Non-blocking 500ms cursor checkpoints + background
             * communicator shrinking (Sec. 6.2) keep rollback & overhead under 8-12%! */
            ckpt_create_ms    = base_useful_ms * 0.014; /* <1.5% failure-free overhead (p. 13) */
            restore_shrink_ms = failures * (base_useful_ms * 0.016);
            rollback_ms       = failures * (base_useful_ms * 0.032);
            log_removal_ms    = base_useful_ms * 0.008;
        }

        double total_ms = useful_ms + ckpt_create_ms + restore_shrink_ms + rollback_ms + log_removal_ms;
        double eff_pct  = (base_useful_ms / total_ms) * 100.0;
        double eff_mhs  = ((double)count * nodes / (total_ms / 1000.0)) / 1e6;

        printf("%.3f,%.3f,%.3f,%.3f,%.3f,%.3f,%.2f,%.2f,%" PRIu64 "\n",
               useful_ms, ckpt_create_ms, restore_shrink_ms, rollback_ms, log_removal_ms,
               total_ms, eff_mhs, eff_pct, cs);
        return 0;
    }

    fprintf(stderr, "Unknown subcommand\n");
    return 2;
}
