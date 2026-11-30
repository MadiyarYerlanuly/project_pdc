/* ============================================================================
 * FILE 1: NAIVE APPROACH (WITHOUT PAPER [5] OPTIMIZATION)
 * ----------------------------------------------------------------------------
 * What happens WITHOUT Melnikov (2026) Section 5:
 *   On EVERY SINGLE iteration of the loop (for every idx from start to end),
 *   the thread calls index_to_password(idx) which performs L integer divisions
 *   (/ 36 and % 36) from scratch, forgetting the previous word immediately!
 *
 *   For 5,000,000 passwords of length 5:
 *   -> 5,000,000 x 5 = 25,000,000 slow CPU division (DIV) instructions!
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

static const char CHARSET[36] = "abcdefghijklmnopqrstuvwxyz0123456789";

/* Naive decoder called on EVERY step of the hot loop (5 divisions per call!) */
static void naive_index_to_password(uint64_t index, int len, char *out, uint64_t *div_counter) {
    for (int pos = len - 1; pos >= 0; --pos) {
        out[pos] = CHARSET[index % 36];
        index /= 36;
    }
    out[len] = '\0';
    *div_counter += (uint64_t)len;
}

int main(void) {
    printf("======================================================================\n");
    printf(" [NAIVE BASELINE] Division (/ 36 and %% 36) on EVERY Single Iteration\n");
    printf("======================================================================\n");

    uint64_t target_idx = START_INDEX + TARGET_OFFSET;
    char target_pw[16];
    uint64_t dummy_divs = 0;
    naive_index_to_password(target_idx, PASS_LEN, target_pw, &dummy_divs);

    printf(" Search Range       : [%llu .. %llu) (%llu candidates)\n",
           (unsigned long long)START_INDEX,
           (unsigned long long)(START_INDEX + NUM_CANDIDATES),
           (unsigned long long)NUM_CANDIDATES);
    printf(" Target Secret Word : '%s' (at index %llu)\n\n",
           target_pw, (unsigned long long)target_idx);

    char candidate[16];
    uint64_t total_divisions = 0;
    uint64_t found_at = 0;
    volatile uint64_t sink = 0; /* Anti-DCE guard */

    struct timespec t0, t1;
    clock_gettime(CLOCK_MONOTONIC, &t0);

    /* ❌ NAIVE HOT LOOP: Divides idx by 36 five times on EVERY single step! */
    for (uint64_t idx = START_INDEX; idx < START_INDEX + NUM_CANDIDATES; ++idx) {
        naive_index_to_password(idx, PASS_LEN, candidate, &total_divisions);
        sink += (uint8_t)candidate[PASS_LEN - 1];

        if (memcmp(candidate, target_pw, PASS_LEN) == 0) {
            found_at = idx;
        }
    }

    clock_gettime(CLOCK_MONOTONIC, &t1);
    double elapsed = (t1.tv_sec - t0.tv_sec) + (t1.tv_nsec - t0.tv_nsec) / 1e9;
    double speed_mcands = (NUM_CANDIDATES / elapsed) / 1e6;

    printf(" -> Target Found At : Index %llu ('%s')\n",
           (unsigned long long)found_at, target_pw);
    printf(" -> Total DIV Ops   : %llu heavy integer divisions!\n",
           (unsigned long long)total_divisions);
    printf(" -> Execution Time  : %.4f seconds\n", elapsed);
    printf(" -> Generation Rate : %.2f Million candidates/sec (Checksum: %llu)\n",
           speed_mcands, (unsigned long long)sink);
    printf("======================================================================\n");
    return 0;
}
