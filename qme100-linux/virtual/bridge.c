/* Standalone ALSA adapter for the qmelab guest. It creates a new endpoint
 * and never selects or connects to an external device. Each incoming SysEx
 * becomes one hex line. A blank reply deliberately simulates silence. */
#include <alsa/asoundlib.h>
#include <stdint.h>
#include <string.h>
#include <unistd.h>

static void check(int status) {
    if (status < 0) {
        fprintf(stderr, "ALSA: %s\n", snd_strerror(status));
        exit(1);
    }
}

static int isolated(void) {
    char hostname[128], line[128];
    FILE *cards = fopen("/proc/asound/cards", "r");
    if (!cards) return 0;
    int ok = fgets(line, sizeof(line), cards) &&
        !strcmp(line, "--- no soundcards ---\n") &&
        !gethostname(hostname, sizeof(hostname)) && !strcmp(hostname, "qmelab");
    fclose(cards);
    return ok;
}

static int answer(snd_seq_t *seq, int port, const uint8_t *frame, size_t size) {
    for (size_t i = 0; i < size; i++) printf("%02x", frame[i]);
    putchar('\n');
    fflush(stdout);

    char line[128];
    uint8_t bytes[64];
    if (!fgets(line, sizeof(line), stdin)) return 0;
    size_t n = strcspn(line, "\n");
    if (line[n] != '\n' || n % 2 || n != strspn(line, "0123456789abcdef")) return 0;
    if (!n) return 1;
    for (size_t j = 0; j < n / 2; j++) {
        if (sscanf(line + 2*j, "%2hhx", &bytes[j]) != 1) return 0;
    }
    if (n < 10 || bytes[0] != 0xf0 || bytes[n/2-1] != 0xf7) return 0;
    /* Limit output to the simulated status, identity, ACK/NAK and MCU replies. */
    if (strcmp(line, "f021257e47502d32120800000000010200000400000000000000020000f7\n") &&
        !(bytes[1] == 0x7e && bytes[2] == 0x48 &&
          ((bytes[3] == 1 && n == 78) || (bytes[3] == 3 && n == 12) ||
           (bytes[3] == 7 && n == 58)))) return 0;
    snd_seq_event_t reply;
    snd_seq_ev_clear(&reply);
    snd_seq_ev_set_source(&reply, port);
    snd_seq_ev_set_subs(&reply);
    snd_seq_ev_set_direct(&reply);
    snd_seq_ev_set_sysex(&reply, n/2, bytes);
    check(snd_seq_event_output_direct(seq, &reply));
    return 1;
}

int main(void) {
    if (!isolated()) {
        fprintf(stderr, "Only run inside the isolated qmelab guest without sound cards.\n");
        return 1;
    }
    snd_seq_t *seq;
    check(snd_seq_open(&seq, "default", SND_SEQ_OPEN_DUPLEX, 0));
    check(snd_seq_set_client_name(seq, "Matribox II"));
    int port = snd_seq_create_simple_port(seq, "Matribox II MIDI 1",
        SND_SEQ_PORT_CAP_READ | SND_SEQ_PORT_CAP_WRITE |
        SND_SEQ_PORT_CAP_SUBS_READ | SND_SEQ_PORT_CAP_SUBS_WRITE,
        SND_SEQ_PORT_TYPE_MIDI_GENERIC | SND_SEQ_PORT_TYPE_HARDWARE);
    check(port);
    fprintf(stderr, "Matribox II virtual · ALSA %d:%d\n", snd_seq_client_id(seq), port);
    size_t length = 0;
    uint8_t frame[1024];
    for (;;) {
        snd_seq_event_t *event;
        check(snd_seq_event_input(seq, &event));
        if (event->type != SND_SEQ_EVENT_SYSEX) continue;
        for (unsigned i = 0; i < event->data.ext.len; i++) {
            uint8_t b = ((uint8_t *)event->data.ext.ptr)[i];
            if (b >= 0xf8) continue;
            if (length >= sizeof(frame) || (!length && b != 0xf0)) return 2;
            frame[length++] = b;
            if (b != 0xf7) continue;
            if (!answer(seq, port, frame, length)) return 3;
            length = 0;
        }
    }
}
