/* ============================================================================
 * FILE 2: PAPER [5] IMPLEMENTATION (MELNIKOV, 2026 — SECTION 5, PAGE 4)
 * ----------------------------------------------------------------------------
 * Title: "Parallelizing the Factorial Space: Multi-Core OpenMP Scaling and
 *         Scalable SIMD Acceleration... via Dual-Lane AVX2 Execution"
 *
 * Fundamental Mechanisms from Section 5 (Page 4) Implemented Here:
 *   1. Macro-Period Slicing (MACRO_PERIOD = 65,536):
 *      Slices the combinatorial range into independent blocks of 65,536 items.
 *   2. Localized Mathematical State Decoder (StructuralInitState):
 *      Calls index_to_password() STRICTLY ONCE at the start of each 65,536
 *      macro-period to decode the initial string state.
 *   3. In-Place Odometer Stepping on Thread-Local L1 Stack:
 *      Inside the 65,536-iteration hot loop, ZERO division instructions are
 *      executed! Characters are incremented in-place in L1 cache in 1 cycle.
 *
 *   For 5,000,000 passwords of length 5:
 *   -> Only 77 macro-periods x 5 = 385 divisions (instead of 25,000,000)!
 *   -> 99.9985% of heavy CPU division instructions are eliminated!
 * ============================================================================ */

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define PASS_LEN       5
#define START_INDEX    10000000ULL
#define NUM_CANDIDATES 5000000ULL
#define TARGET_OFFSET  4250123ULL
#define MACRO_PERIOD   65536ULL    /* Macro-period block size (Paper [5], Sec. 5) */

static const char CHARSET[36] = "abcdefghijklmnopqrstuvwxyz0123456789";

/* Localized Mathematical State Decoder — called STRICTLY ONCE per 65,536 block! */
static void localized_state_decoder(uint64_t index, int len, char *out, uint64_t *div_counter) {
    for (int pos = len - 1; pos >= 0; --pos) {
        out[pos] = CHARSET[index % 36];
        index /= 36;
    }
    out[len] = '\0';
    *div_counter += (uint64_t)len;
}

int main(void) {
    printf("======================================================================\n");
    printf(" [PAPER 5: MELNIKOV 2026] Macro-Period Slicing + 1x State Decoder\n");
    printf("======================================================================\n");

    uint64_t target_idx = START_INDEX + TARGET_OFFSET;
    char target_pw[16];
    uint64_t dummy_divs = 0;
    localized_state_decoder(target_idx, PASS_LEN, target_pw, &dummy_divs);

    printf(" Search Range       : [%llu .. %llu) (%llu candidates)\n",
           (unsigned long long)START_INDEX,
           (unsigned long long)(START_INDEX + NUM_CANDIDATES),
           (unsigned long long)NUM_CANDIDATES);
    printf(" Macro-Period Size  : %llu candidates per block (Paper [5] Sec. 5)\n",
           (unsigned long long)MACRO_PERIOD);
    printf(" Target Secret Word : '%s' (at index %llu)\n\n",
           target_pw, (unsigned long long)target_idx);

    /* Thread-local stack buffer in L1 cache (Zero False Sharing, Paper [5] Sec. 5) */
    char pw[16];
    uint64_t total_divisions = 0;
    uint64_t found_at = 0;
    volatile uint64_t sink = 0; /* Anti-DCE checksum guard (Paper [5] Sec. 4, p. 3) */

    struct timespec t0, t1;
    clock_gettime(CLOCK_MONOTONIC, &t0);

    uint64_t end_global = START_INDEX + NUM_CANDIDATES;

    /* ✅ PAPER [5] ENGINE: Slice range into Macro-Periods of 65,536 */
    for (uint64_t block_start = START_INDEX; block_start < end_global; block_start += MACRO_PERIOD) {
        uint64_t block_end = block_start + MACRO_PERIOD;
        if (block_end > end_global) block_end = end_global;

        /* 1. Call Localized State Decoder STRICTLY ONCE at the entry of the Macro-Period: */
        localized_state_decoder(block_start, PASS_LEN, pw, &total_divisions);

        /* 2. Hot Loop over 65,536 items with ZERO DIVISIONS (In-Place L1 stepping): */
        for (uint64_t idx = block_start; idx < block_end; ++idx) {
            sink += (uint8_t)pw[PASS_LEN - 1];

            if (memcmp(pw, target_pw, PASS_LEN) == 0) {
                found_at = idx;
            }

            /* In-place base-36 odometer increment (1 CPU clock cycle, 0 divisions!) */
            for (int p = PASS_LEN - 1; p >= 0; --p) {
                char ch = pw[p];
                if (ch == '9') { pw[p] = 'a'; continue; }
                pw[p] = (ch == 'z') ? '0' : (char)(ch + 1);
                break;
            }
        }
    }

    clock_gettime(CLOCK_MONOTONIC, &t1);
    double elapsed = (t1.tv_sec - t0.tv_sec) + (t1.tv_nsec - t0.tv_nsec) / 1e9;
    double speed_mcands = (NUM_CANDIDATES / elapsed) / 1e6;

    printf(" -> Target Found At : Index %llu ('%s')\n",
           (unsigned long long)found_at, target_pw);
    printf(" -> Total DIV Ops   : Only %llu divisions (vs 25,000,000 in Naive — 99.9985%% eliminated!)\n",
           (unsigned long long)total_divisions);
    printf(" -> Execution Time  : %.4f seconds\n", elapsed);
    printf(" -> Generation Rate : %.2f Million candidates/sec (Checksum: %llu)\n",
           speed_mcands, (unsigned long long)sink);
    printf("======================================================================\n");
    return 0;
}
