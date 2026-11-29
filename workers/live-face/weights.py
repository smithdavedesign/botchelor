"""MuseTalk 1.5's weights into ./models (run from the MuseTalk directory). Their download_weights.sh calls commands
that newer huggingface_hub and gdown no longer have, so this is the same list through the hub's Python API.

Every download is pinned: each Hugging Face repo to a commit (a later push to the repo changes nothing here), and the
two files from elsewhere to their sha256, checked before the build goes on. A new version is a new pin, on purpose."""
import hashlib
import os
import subprocess
import sys

from huggingface_hub import snapshot_download

# (repo, commit, folder, files). The commits are each repo's main on 2026-11-28; MuseTalk's newest one there only changed
# its LICENSE and NOTICE, so the weights are the ones the worker was built and tested with (last changed 2025-03-31).
JOBS = [
    ("TMElyralab/MuseTalk", "c9ac4cdcedcae22c186fbbf67261961e246c4760", "models", ["musetalkV15/musetalk.json", "musetalkV15/unet.pth"]),
    ("stabilityai/sd-vae-ft-mse", "31f26fdeee1355a5c34592e401dd41e45d25a493", "models/sd-vae", ["config.json", "diffusion_pytorch_model.bin"]),
    ("openai/whisper-tiny", "169d4a4341b33bc18d8881c4b69c2e104e1cc0af", "models/whisper", ["config.json", "pytorch_model.bin", "preprocessor_config.json"]),
    ("yzd-v/DWPose", "1a7144101628d69ee7a3768d1ee3a094070dc388", "models/dwpose", ["dw-ll_ucoco_384.pth"]),
]
for repo, revision, d, pats in JOBS:
    print("->", repo, revision[:12], d, flush=True)
    snapshot_download(repo_id=repo, revision=revision, local_dir=d, allow_patterns=pats)

# The face parser (a Google Drive file) and its ResNet backbone (torchvision's), with the sha256 each must have: the
# Drive file's matches a Hugging Face mirror's (ManyOtherFunctions/face-parse-bisent), and the ResNet's starts with the
# 5c106cde in its own name, as torchvision's files do.
FILES = [
    ("models/face-parse-bisent/79999_iter.pth", "468e13ca13a9b43cc0881a9f99083a430e9c0a38abd935431d1c28ee94b26567",
     [sys.executable, "-m", "gdown", "154JgKpzCPW82qINcVieuPH3fZ2e0P812", "-O"]),
    ("models/face-parse-bisent/resnet18-5c106cde.pth", "5c106cde386e87d4033832f2996f5493238eda96ccf559d1d62760c4de0613f8",
     ["curl", "-fsSL", "https://download.pytorch.org/models/resnet18-5c106cde.pth", "-o"]),
]


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


os.makedirs("models/face-parse-bisent", exist_ok=True)
for path, want, fetch in FILES:
    if not os.path.exists(path):
        subprocess.check_call([*fetch, path])
    got = sha256(path)
    if got != want:
        sys.exit(f"checksum mismatch: {path} is {got}, expected {want}")

for p in ["models/musetalkV15/unet.pth", "models/sd-vae/diffusion_pytorch_model.bin", "models/whisper/pytorch_model.bin", "models/dwpose/dw-ll_ucoco_384.pth", "models/face-parse-bisent/79999_iter.pth", "models/face-parse-bisent/resnet18-5c106cde.pth"]:
    size = os.path.getsize(p) if os.path.exists(p) else 0
    print(f"{size:>12} {p}")
    if size < 1_000_000:
        sys.exit(f"missing or truncated: {p}")
print("WEIGHTS_OK")
