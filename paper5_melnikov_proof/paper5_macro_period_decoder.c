/* ============================================================================
 * FILE 2: PAPER [5] IMPLEMENTATION (MELNIKOV, 2026 — SECTION 5, PAGE 4)
 * Cross-platform (Windows / macOS Intel & Apple Silicon / Linux Ubuntu)
 * ============================================================================ */

#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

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

#define PASS_LEN       5
#define START_INDEX    10000000ULL
#define NUM_CANDIDATES 5000000ULL
#define TARGET_OFFSET  4250123ULL
#define MACRO_PERIOD   65536ULL

static const char CHARSET[36] = "abcdefghijklmnopqrstuvwxyz0123456789";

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

    char pw[16];
    uint64_t total_divisions = 0;
    uint64_t found_at = 0;
    volatile uint64_t sink = 0;

    double t0 = now_sec();
    uint64_t end_global = START_INDEX + NUM_CANDIDATES;

    for (uint64_t block_start = START_INDEX; block_start < end_global; block_start += MACRO_PERIOD) {
        uint64_t block_end = block_start + MACRO_PERIOD;
        if (block_end > end_global) block_end = end_global;

        localized_state_decoder(block_start, PASS_LEN, pw, &total_divisions);

        for (uint64_t idx = block_start; idx < block_end; ++idx) {
            sink += (uint8_t)pw[PASS_LEN - 1];

            if (memcmp(pw, target_pw, PASS_LEN) == 0) {
                found_at = idx;
            }

            for (int p = PASS_LEN - 1; p >= 0; --p) {
                char ch = pw[p];
                if (ch == '9') { pw[p] = 'a'; continue; }
                pw[p] = (ch == 'z') ? '0' : (char)(ch + 1);
                break;
            }
        }
    }

    double elapsed = now_sec() - t0;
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
