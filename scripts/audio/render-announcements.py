"""Rebuild the station announcements offline, from a scratch directory.

Place kokoro-v1.0.onnx and voices-v1.0.bin there (see LICENSES.md).
Requires Python 3.11, kokoro-onnx==0.6.1, misaki[ja]==0.9.4, scipy,
soundfile, ffmpeg with libmp3lame, and the same Node as the game.
Writes packs/ and wav/ only in the working directory. Listen before copying
the contents of packs/ to src/audio/announcements/.
"""

import json
import os
import subprocess
from hashlib import sha256
from pathlib import Path

import numpy as np
import onnxruntime as rt
import soundfile as sf
from kokoro_onnx import Kokoro
from misaki.cutlet import HEPBURN, Cutlet, Word
from scipy.signal import butter, sosfilt

opt = rt.SessionOptions()
opt.intra_op_num_threads = 4
opt.inter_op_num_threads = 1
k = Kokoro.from_session(
    rt.InferenceSession("kokoro-v1.0.onnx", opt, providers=["CPUExecutionProvider"]),
    "voices-v1.0.bin",
)
c = Cutlet.__new__(Cutlet)
c.table = HEPBURN
c.exceptions = {}


def jp(h):
    return " ".join(c._romaji_word(Word(w, w, 6)) for w in h.split(" "))


def say(line, lang):
    return k.tokenizer.phonemize(line, "en-us" if lang == "en" else "es")


root = Path(__file__).resolve().parents[2]
stops = json.loads(
    subprocess.check_output(
        [
            "node",
            "--experimental-strip-types",
            "--input-type=module",
            "-e",
            (
                'import {STATIONS} from "./src/data/stations.ts";'
                "console.log(JSON.stringify(STATIONS.map(s => [s.placeId, s.nameKana])))"
            ),
        ],
        cwd=root,
    )
)
# Avoid names being anglicized or read as Spanish words.
pron = {
    "nagoya": "naɡˈoja",
    "himeji": "himˈeʤi",
    "susukino": "sɯsˈɯkino",
    "nishiki": "niʃˈiki",
    "nara": "nˈaɾa",
    "koyasan": "koːjasˈan",
    "kanazawa": "kanazˈawa",
    "takayama": "takajˈama",
    "fukuoka": "fukuˈoka",
    "karuizawa": "kaɾuizˈawa",
    "hiroshima": "hiɾoʃˈima",
    "tokyo": "tˈokjo",
    "sendai": "sendˈai",
    "dotonbori": "doːtombˈoɾi",
    "shizuoka": "ʃizuˈoka",
    "kamakura": "kamˈakuɾa",
    "ureshino": "ɯɾeʃˈino",
    "yasugi": "jasˈɯɡi",
    "gokayama": "ɡokajˈama",
    "kochi": "kˈoːʧi",
    "nagasaki": "naɡasˈaki",
    "motonosumi": "motonosˈɯmi",
    "beppu": "bˈeppɯ",
    "hirosaki": "hiɾosˈaki",
    "yokkaichi": "jokkˈaiʧi",
    "chiba": "ʧˈiba",
    "naha": "nˈaha",
    "kurashiki": "kɯɾaʃˈiki",
    "niigata": "niːɡˈata",
    "omiya": "oːmˈija",
    "mito": "mˈito",
    "utsunomiya": "ɯtsɯnomˈija",
    "kusatsu": "kɯsˈatsɯ",
    "aizu": "ˈaizɯ",
    "ginzan-onsen": "ɡinzˈan ˈonsen",
    "morioka": "moɾiˈoka",
    "akita": "akˈita",
    "fukui": "fɯkˈɯi",
    "kofu": "kˈoːfɯ",
    "otsu": "ˈoːtsɯ",
    "tottori": "tottˈoɾi",
    "takamatsu": "takamˈatsɯ",
    "naruto": "naɾˈɯto",
    "matsuyama": "matsɯjˈama",
    "kumamoto": "kɯmamˈoto",
    "miyazaki": "mijazˈaki",
    "kagoshima": "kaɡoʃˈima",
}
assert set(pron) == {s[0] for s in stops}


def phrases():
    yield (
        "common",
        {
            "jaLeft": jp("おでぐち わ ひだりがわ です") + ".",
            "jaRight": jp("おでぐち わ みぎがわ です") + ".",
            "jaClosing": jp("どあ が しまります")
            + ", "
            + jp("ごちゅーい ください")
            + ".",
            "esLeft": say("Salida por la izquierda.", "es"),
            "esRight": say("Salida por la derecha.", "es"),
            "esClosing": say("Atención, se cierran las puertas.", "es"),
            "enLeft": say("Doors will open on the left.", "en"),
            "enRight": say("Doors will open on the right.", "en"),
            "enClosing": say("Please stand clear of the closing doors.", "en"),
            "jaManual": jp("どあ が しまります") + ".",
        },
    )
    for key, kana in stops:
        a = jp(
            kana.replace("こう", "こー")
            .replace("とう", "とー")
            .replace("どう", "どー")
            .replace("ごう", "ごー")
            .replace("きょう", "きょー")
            .replace("ちゅう", "ちゅー")
            .replace("みい", "み い")
        )
        b = pron[key]
        yield (
            key,
            {
                "jaNext": jp("つぎ わ") + ", " + a + ", " + a + " " + jp("です") + ".",
                "jaArrive": jp("まもなく") + ", " + a + " " + jp("です") + ".",
                "esNext": say("Próxima estación,", "es")
                + " "
                + b.replace("ɯ", "u")
                + ".",
                "enNext": say("The next stop is", "en")
                + " "
                + b.replace("ɯ", "u").replace("ɾ", "ɹ")
                + ".",
            },
        )


voices = {"ja": ("jf_alpha", 0.94), "es": ("em_alex", 0.97), "en": ("af_heart", 0.99)}
SR = 24000
os.makedirs("wav", exist_ok=True)
os.makedirs("packs", exist_ok=True)
manifest = {}
for key, lines in phrases():
    pack = []
    slots = {}
    for id, ps in lines.items():
        voice, speed = voices[id[:2]]
        missing = set(ps) - set(k.tokenizer.vocab)
        assert not missing, missing
        file = Path("wav") / (key + "-" + id + ".wav")
        stamp = sha256((ps + voice + str(speed)).encode()).hexdigest()
        if (
            not file.exists()
            or not file.with_suffix(".sha").exists()
            or file.with_suffix(".sha").read_text() != stamp
        ):
            y, sr = k.create(ps, voice=voice, speed=speed, is_phonemes=True)
            assert sr == SR
            y = sosfilt(
                butter(2, [120, 7600], btype="bandpass", fs=sr, output="sos"), y
            )
            edges = np.where(np.abs(y) > 0.009)[0]
            y = y[max(0, edges[0] - 1440) : edges[-1] + 2160]
            y = y * (0.092 / max(1e-6, np.sqrt(np.mean(y * y))))
            y = 0.78 * np.tanh(y / 0.78)
            sf.write(file, y, sr)
            file.with_suffix(".sha").write_text(stamp)
        y, _ = sf.read(file)
        print(key, id, round(len(y) / SR, 2), ps, flush=True)
        assert 0.6 < len(y) / SR < 7.0
        pack.append(np.zeros(3600))
        slots[id] = [sum(map(len, pack)), len(y)]
        pack.append(y)
    pack.append(np.zeros(3600))
    path = "packs/" + key + ".mp3"
    subprocess.run(
        [
            "ffmpeg",
            "-loglevel",
            "error",
            "-y",
            "-f",
            "f32le",
            "-ar",
            str(SR),
            "-ac",
            "1",
            "-i",
            "-",
            "-map_metadata",
            "-1",
            "-c:a",
            "libmp3lame",
            "-b:a",
            "64k",
            path,
        ],
        input=np.concatenate(pack).astype(np.float32).tobytes(),
        check=True,
    )
    manifest[key] = slots
with Path("packs/takes.ts").open("w", encoding="utf8") as out:
    print(
        "// Offsets and lengths in original 24 kHz samples, before device resampling.",
        file=out,
    )
    print("export const takes = {", file=out)
    for name, slots in manifest.items():
        data = json.dumps(slots, separators=(",", ":"))
        print(f"  '{name}': {data},", file=out)
    print("} as const", file=out)
