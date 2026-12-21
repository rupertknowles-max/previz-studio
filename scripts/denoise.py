"""Optional CPU postprocessing for Blender builds without a native denoiser."""
import sys

import numpy as np
import oidn
from PIL import Image

image = Image.open(sys.argv[1]).convert("RGB")
pixels = (np.asarray(image, dtype=np.float32) / 255) ** 2.2
output = np.empty_like(pixels)
device = oidn.NewDevice()
oidn.CommitDevice(device)
filt = oidn.NewFilter(device, "RT")
for name, data in [("color", pixels), ("output", output)]:
    oidn.SetSharedFilterImage(filt, name, data, oidn.FORMAT_FLOAT3, *image.size)
oidn.CommitFilter(filt)
oidn.ExecuteFilter(filt)
if oidn.GetDeviceError(device):
    raise RuntimeError("Denoising failed")
oidn.ReleaseFilter(filt)
oidn.ReleaseDevice(device)
rgb = np.clip(output, 0, 1) ** (1/2.2) * 255
Image.fromarray(rgb.round().astype(np.uint8)).save(sys.argv[2])
