"""Compone la música de «Doce metros»: un vals original de 16 compases.

    python musica.py salida.wav

Cuerdas pulsadas con el algoritmo de Karplus-Strong. No usa grabaciones ajenas.
"""

import sys
import wave

import numpy as np

RATE = 48_000
BEAT = 0.625  # segundos: 96 pulsos por minuto, compases de 1,875 s
NAMES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
random = np.random.default_rng(12)


def pitch(note: str) -> float:
    step = NAMES[note[0]] + note.count("#") - note.count("b")
    return 440.0 * 2 ** ((step + 12 * (int(note[-1]) + 1) - 69) / 12)


def pluck(note: str, seconds: float, damping: float, softness: int) -> np.ndarray:
    """Una cuerda: ruido que da vueltas por un retardo y se va apagando."""
    period = RATE / pitch(note)
    size = int(period)
    loop = random.uniform(-1, 1, size)
    for _ in range(softness):
        loop = (loop + np.roll(loop, 1)) / 2
    total = int(seconds * RATE)
    sound = np.empty(total)
    for start in range(0, total, size):
        part = loop[: min(size, total - start)]
        sound[start : start + len(part)] = part
        loop = damping * (0.5 * loop + 0.5 * np.roll(loop, 1))
    # Corrige la afinación: el periodo entero y el filtro la desvían un poco.
    ratio = (size + 0.5) / period
    sound = np.interp(np.arange(int(total / ratio)) * ratio, np.arange(total), sound)
    fade = min(len(sound), 900)
    sound[-fade:] *= np.linspace(1, 0, fade)
    return sound / max(1e-9, np.abs(sound).max())


def add(track: np.ndarray, sound: np.ndarray, beat: float, level: float, pan: float) -> None:
    start = int(max(0.0, beat * BEAT + random.normal(0, 0.006)) * RATE)
    end = min(len(track), start + len(sound))
    if end > start:
        track[start:end, 0] += sound[: end - start] * level * np.cos(pan * np.pi / 2)
        track[start:end, 1] += sound[: end - start] * level * np.sin(pan * np.pi / 2)


HARMONY = {
    "Dm": ("D2", ["A3", "D4", "F4"]),
    "Gm": ("G2", ["Bb3", "D4", "G4"]),
    "A": ("A2", ["A3", "C#4", "G4"]),
    "Bb": ("Bb2", ["Bb3", "D4", "F4"]),
    "F": ("F2", ["A3", "C4", "F4"]),
    "C": ("C3", ["G3", "C4", "E4"]),
}
CHORDS = ["Dm", "Dm", "Gm", "A", "Dm", "Bb", "Gm", "A", "F", "C", "Dm", "Bb", "Gm", "A", "Dm", "Dm"]

# (pulso, nota, duración) de la mandolina.
MELODY = [
    (3, "A4", 1), (4, "D5", 1), (5, "E5", 1), (6, "F5", 2), (8, "D5", 1), (9, "E5", 1), (10, "C#5", 1), (11, "A4", 1),
    (12, "D5", 2), (14, "F5", 1), (15, "D5", 1.5), (16.5, "C5", 0.5), (17, "Bb4", 1), (18, "G5", 2), (20, "F5", 1),
    (21, "E5", 1), (22, "C#5", 1), (23, "E5", 1), (24, "A5", 2), (26, "F5", 1), (27, "G5", 1.5), (28.5, "F5", 0.5),
    (29, "E5", 1), (30, "F5", 1), (31, "D5", 1), (32, "A4", 1), (33, "Bb4", 1), (34, "D5", 1), (35, "F5", 1),
    (36, "G5", 1), (37, "F5", 1), (38, "D5", 1), (39, "E5", 1.5), (40.5, "D5", 0.5), (41, "C#5", 1), (42, "D5", 4),
]


def compose() -> np.ndarray:
    track = np.zeros((int((len(CHORDS) * 3 * BEAT + 0.2) * RATE), 2))
    for bar, chord in enumerate(CHORDS):
        bass, notes = HARMONY[chord]
        add(track, pluck(bass, 1.8, 0.9965, 5), bar * 3, 0.55, 0.5)
        if bar == len(CHORDS) - 1:
            for k, note in enumerate(["D3", "A3", "D4", "F4", "A4", "D5"]):
                add(track, pluck(note, 1.9, 0.997, 2), bar * 3 + k * 0.07, 0.2, 0.35 + k * 0.06)
            continue
        for beat in (1, 2):
            for k, note in enumerate(notes):
                add(track, pluck(note, 0.7, 0.985, 2), bar * 3 + beat + k * 0.02, 0.15, 0.3)
    for beat, note, length in MELODY:
        strokes = max(1, round(length * 6)) if length >= 1.5 else 1  # trémolo en las notas largas
        for k in range(strokes):
            level = 0.34 if strokes == 1 else 0.2 + 0.1 * np.sin(np.pi * k / strokes)
            add(track, pluck(note, 0.9, 0.992, 1), beat + k * length / strokes, level, 0.68)
    return track


def room(track: np.ndarray) -> np.ndarray:
    """Reverberación corta: ruido que decae, aplicado por FFT."""
    size = int(1.3 * RATE)
    decay = np.exp(-np.arange(size) / (0.32 * RATE))
    wet = np.empty_like(track)
    for channel in range(2):
        impulse = random.normal(0, 1, size) * decay
        impulse = np.convolve(impulse, np.ones(14) / 14, "same")
        n = len(track) + size
        wet[:, channel] = np.fft.irfft(np.fft.rfft(track[:, channel], n) * np.fft.rfft(impulse, n), n)[: len(track)]
    return track + wet * 0.22 * np.abs(track).max() / np.abs(wet).max()


mix = room(compose())
mix = np.tanh(mix / np.abs(mix).max() * 1.25) * 0.85
mix[-int(0.4 * RATE) :] *= np.linspace(1, 0, int(0.4 * RATE))[:, None]
with wave.open(sys.argv[1], "wb") as file:
    file.setnchannels(2)
    file.setsampwidth(2)
    file.setframerate(RATE)
    file.writeframes((mix * 32767).astype("<i2").tobytes())
print(f"{len(mix) / RATE:.2f} s")
