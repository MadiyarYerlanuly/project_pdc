#include "../../src_w6_w7/include/sha256.h"
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#ifdef _OPENMP
#include <omp.h>
#endif

/* Controlled 5-character base-36 workload. Each block can start independently. */
#define LENGTH 5
#define BLOCK 65536ULL
#define KEYSPACE 60466176ULL

static void next_password(char *p) {
    for (int i = LENGTH - 1; i >= 0; --i) {
        if (p[i] == '9') p[i] = 'a';
        else { p[i] = p[i] == 'z' ? '0' : (char)(p[i] + 1); break; }
    }
}

static int self_test(void) {
    if (!sha256_self_test()) return 0;
    const uint64_t starts[] = {0, 35, 36, 1295, 1296, BLOCK - 1, BLOCK,
                               10000000, KEYSPACE - 100};
    char incremental[LENGTH + 1], decoded[LENGTH + 1];
    for (size_t k = 0; k < sizeof(starts)/sizeof(starts[0]); ++k) {
        uint64_t end = starts[k] + 100;
        if (end > KEYSPACE) end = KEYSPACE;
        index_to_password(starts[k], LENGTH, incremental);
        for (uint64_t i = starts[k]; i < end; ++i) {
            index_to_password(i, LENGTH, decoded);
            if (strcmp(incremental, decoded)) return 0;
            next_password(incremental);
        }
    }
    puts("Candidate mapping self-test passed.");
    return 1;
}

int main(int argc, char **argv) {
    if (argc == 2 && !strcmp(argv[1], "selftest")) return !self_test();
    if (argc != 5) { fprintf(stderr, "Usage: benchmark MODE COUNT THREADS START\n"); return 2; }
    const int hash = argv[1][0] == 'h';
    const int incremental = argv[1][1] == '1';
    if ((argv[1][0] != 'h' && argv[1][0] != 'g') ||
        (argv[1][1] != '0' && argv[1][1] != '1') || argv[1][2]) return 2;
    uint64_t count = strtoull(argv[2], NULL, 10), start = strtoull(argv[4], NULL, 10);
    int threads = atoi(argv[3]), actual_threads = 1;
    if (!count || threads < 1 || start >= KEYSPACE || count > KEYSPACE - start) return 2;
#ifndef _OPENMP
    if (threads != 1) { fprintf(stderr, "OpenMP is not available.\n"); return 2; }
#endif
    uint8_t target[32];
    sha256_compute((const uint8_t *)"abcde", LENGTH, target);
    uint64_t blocks = (count + BLOCK - 1) / BLOCK, checksum = 0, matches = 0;
#ifdef _OPENMP
    omp_set_dynamic(0);
    #pragma omp parallel num_threads(threads) reduction(+:checksum,matches)
    {
        #pragma omp single
        actual_threads = omp_get_num_threads();
        #pragma omp for schedule(static)
#endif
        for (uint64_t b = 0; b < blocks; ++b) {
            uint64_t first = start + b * BLOCK, end = first + BLOCK;
            if (end > start + count) end = start + count;
            char pass[LENGTH + 1];
            if (incremental) index_to_password(first, LENGTH, pass);
            for (uint64_t i = first; i < end; ++i) {
                if (!incremental) index_to_password(i, LENGTH, pass);
                if (hash) {
                    uint8_t digest[32];
                    sha256_compute((const uint8_t *)pass, LENGTH, digest);
                    for (int j = 0; j < 32; ++j) checksum += digest[j];
                    matches += memcmp(digest, target, 32) == 0;
                } else {
                    for (int j = 0; j < LENGTH; ++j) checksum += (uint8_t)pass[j];
                }
                if (incremental) next_password(pass);
            }
        }
#ifdef _OPENMP
    }
#endif
    printf("%" PRIu64 ",%" PRIu64 ",%d\n", checksum, matches, actual_threads);
    return 0;
}
