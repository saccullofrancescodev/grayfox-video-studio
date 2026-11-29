"""Build a small editable essay sequence with synthetic media on the editing PC."""
from pathlib import Path
import argparse
import math
import shutil
import struct
import subprocess
import tempfile
import wave
import xml.etree.ElementTree as ET

FPS = 25
HZ = 48000


def tag(parent, name, value):
    node = ET.SubElement(parent, name)
    node.text = str(value)
    return node


def rate(parent):
    node = ET.SubElement(parent, "rate")
    tag(node, "timebase", FPS)
    tag(node, "ntsc", "FALSE")


def wav(path, frequency, seconds):
    # One quiet, distinct tone per role. These stand in for personal recordings.
    second = b"".join(struct.pack("<h", round(1100 * math.sin(2 * math.pi * frequency * i / HZ)))
                      for i in range(HZ))
    with wave.open(str(path), "wb") as out:
        out.setparams((1, 2, HZ, 0, "NONE", "not compressed"))
        out.writeframes(second * seconds)


def sample_format(video):
    node = ET.Element("samplecharacteristics")
    if video:
        rate(node)
        for k, v in [("width", 640), ("height", 360), ("anamorphic", "FALSE"),
                     ("pixelaspectratio", "square"), ("fielddominance", "none")]:
            tag(node, k, v)
    else:
        tag(node, "depth", 16)
        tag(node, "samplerate", HZ)
    return node


def sequence(directory, final_path):
    root = ET.Element("xmeml", version="5")
    seq = ET.SubElement(root, "sequence", id="essay-demo")
    tag(seq, "name", "Copione - prova audio e immagini")
    tag(seq, "duration", 10 * FPS)
    rate(seq)
    media = ET.SubElement(seq, "media")
    video = ET.SubElement(media, "video")
    ET.SubElement(video, "format").append(sample_format(True))
    picture = ET.SubElement(video, "track")
    audio = ET.SubElement(media, "audio")
    ET.SubElement(audio, "format").append(sample_format(False))
    narration, original, music = [ET.SubElement(audio, "track") for _ in range(3)]
    seen = set()

    def clip(track, filename, label, start, end, source_in, length, is_video=False):
        key = Path(filename).stem
        item = ET.SubElement(track, "clipitem", id=f"clip-{key}-{start}")
        tag(item, "name", label)
        tag(item, "duration", length * FPS)
        rate(item)
        for k, v in [("start", start), ("end", end), ("in", source_in),
                     ("out", source_in + end - start)]:
            tag(item, k, v * FPS)
        file = ET.SubElement(item, "file", id=f"file-{key}")
        if key not in seen:
            seen.add(key)
            tag(file, "name", filename)
            tag(file, "pathurl", (final_path / filename).as_uri())
            rate(file)
            tag(file, "duration", length * FPS)
            stream = ET.SubElement(ET.SubElement(file, "media"), "video" if is_video else "audio")
            stream.append(sample_format(is_video))
            if not is_video:
                tag(stream, "channelcount", 1)
        if not is_video:
            source = ET.SubElement(item, "sourcetrack")
            tag(source, "mediatype", "audio")
            tag(source, "trackindex", 1)

    clip(picture, "gameplay.mp4", "Esempio di gameplay", 0, 10, 0, 10, True)
    clip(narration, "voce.wav", "Voce del copione", 0, 4, 0, 8)
    clip(original, "originale.wav", "Audio misto della clip", 4, 6, 4, 10)
    clip(narration, "voce.wav", "Riprende il copione", 6, 10, 4, 8)
    clip(music, "musica.wav", "Colonna sonora continua", 0, 10, 0, 10)
    ET.indent(root)
    (directory / "Copione.xml").write_bytes(b'<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE xmeml>\n' + ET.tostring(root, encoding="utf-8"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path, help="New directory for the demo")
    dest = parser.parse_args().output.resolve()
    if dest.exists():
        parser.error("La cartella di destinazione esiste già. Scegli una nuova cartella.")
    if not shutil.which("ffmpeg"):
        parser.error("Installa FFmpeg e aggiungilo al PATH.")
    dest.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest.parent) as temp:
        stage = Path(temp) / "demo"
        stage.mkdir()
        subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i",
                        "testsrc2=size=640x360:rate=25:duration=10", "-an", "-c:v",
                        "mpeg4", "-q:v", "4", str(stage / "gameplay.mp4")], check=True)
        for name, freq, seconds in [("voce", 440, 8), ("originale", 660, 10), ("musica", 110, 10)]:
            wav(stage / (name + ".wav"), freq, seconds)
        sequence(stage, dest)
        stage.rename(dest)
    print(dest / "Copione.xml")


if __name__ == "__main__":
    main()
