"""Sets the rendered frames on the black plate and writes the files the emails use.
Run: python3 design/email/plates.py <frames folder> <out folder> [name]
With a name it writes one square GIF, to compare directions."""
import glob, subprocess, sys, tempfile
import numpy as np
from PIL import Image

source, out = sys.argv[1:3]
frames = [Image.open(f).convert("RGBA") for f in sorted(glob.glob(source + "/*.png"))]
CALM = 5
INK, LOOK = (9, 9, 11), 9.2 / 7.6  # the picture is that much wider than the ring

def plate(width, height, ring):
    """Everything at twice the shown size. The background is one flat colour, so only the ring costs bytes."""
    side = round(ring * 2 * LOOK); at = (width - side // 2, height - side // 2); done = []
    for frame in frames:
        # Resize premultiplied, so no dark or light fringe appears along the edge.
        small = frame.convert("RGBa").resize((side, side), Image.LANCZOS).convert("RGBA")
        page = Image.new("RGB", (width * 2, height * 2), INK); page.paste(small, at, small); done.append(page)
    return done

def clean(page):
    """The ring in pure greys and only the point in blue: truer to the logo, and far fewer colours to store."""
    c = np.asarray(page).astype(float); blue = np.clip((c[..., 2:] - c[..., :1] - 34) / 40, 0, 1)
    c = np.where(c.max(axis=2, keepdims=True) < 14, INK, c.mean(axis=2, keepdims=True) * (1 - blue) + c * blue)
    return Image.fromarray(c.round().astype("uint8"))

def save(pages, path, colors=56):
    with tempfile.TemporaryDirectory() as folder:
        shown = None
        for i, page in enumerate(pages):
            c = np.asarray(clean(page)).astype(int)
            # A lit pixel that hardly changes stays as it is on screen and costs nothing in this frame.
            if shown is not None: c = np.where((np.abs(c - shown).max(axis=2, keepdims=True) <= CALM) & (c.max(axis=2, keepdims=True) > 14), shown, c)
            shown = c; Image.fromarray(c.astype("uint8")).save(f"{folder}/{i:03d}.png")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-framerate", "20", "-i", folder + "/%03d.png", "-filter_complex",
            f"split[a][b];[a]palettegen=max_colors={colors}:reserve_transparent=1:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle",
            "-loop", "0", path], check=True)

if len(sys.argv) > 3:
    save(plate(170, 170, 118), f"{out}/{sys.argv[3]}.gif", 64)
else:
    for name, height, ring in (("circles-invitation-1", 340, 136), ("circles-letter-1", 200, 76)):
        pages = plate(600, height, ring); save(pages, f"{out}/{name}.gif")
        clean(pages[0]).quantize(128, dither=Image.NONE).save(f"{out}/{name}.png", optimize=True)
