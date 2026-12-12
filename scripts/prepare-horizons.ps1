<#
  prepare-horizons — the home scene's painted horizons, from the paintings
  ---------------------------------------------------------------------------
  For public/reserve/horizons/. Each horizon is a pair of paintings of one
  landscape on a transparent sky, 1493 x 640, one by day and one by night:
  the scene shows the day one and fades the night one over it at dusk
  (components/home/Backdrop.jsx; placement in lib/house/materials.js,
  HORIZON_IMAGES).

  With Windows' own image codecs (WIC: reads WebP and PNG, no dependency):
    - a WebP painting is copied as it is (already small);
    - a PNG painting is cropped to 1493 px wide from `shift` columns (a night
      painting a few pixels wider than its day one: the shift that lines the
      two outlines up) and its colours are stored on 6 bits (invisible on a
      painting, a third lighter to download);
    - a 104 x 104 thumbnail of the day painting, a square of 397 px of it
      centred on (thumbX, thumbY), for the toolbar's swatch
      (<id>-thumb.png): the swatches do not download the paintings.

  Usage (Windows PowerShell), with the delivery's numbered files in a folder:
    powershell -ExecutionPolicy Bypass -File scripts/prepare-horizons.ps1 -Source <folder>
#>
param([Parameter(Mandatory = $true)][string]$Source)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName PresentationCore
Add-Type -TypeDefinition @'
public static class HorizonPixels {
  /** Every colour channel of a BGRA buffer on 6 bits, alpha untouched. */
  public static void SixBits(byte[] px) {
    for (int i = 0; i < px.Length; i++) {
      if ((i & 3) != 3) px[i] = (byte)System.Math.Min(255, (px[i] & ~3) + 2);
    }
  }
}
'@

$Out = Join-Path $PSScriptRoot '..\public\reserve\horizons'
$W = 1493
$H = 640
$ThumbSide = 397
$ThumbPx = 104

# The delivery of 2026-12-12: stored horizon id, day and night files,
# the night file's shift (PNG only) and the thumbnail's centre.
$Pairs = @(
  @{ id = 'forest'; day = '18.webp'; night = '19.webp'; thumbX = 1080; thumbY = 300 },
  @{ id = 'valley'; day = '14.png'; night = '15.png'; shift = 1; thumbX = 1150; thumbY = 290 },
  @{ id = 'city'; day = '16.webp'; night = '17.webp'; thumbX = 900; thumbY = 290 },
  @{ id = 'hills'; day = '20.webp'; night = '21.webp'; thumbX = 1080; thumbY = 290 },
  @{ id = 'sea'; day = '22.webp'; night = '23.webp'; thumbX = 1000; thumbY = 310 },
  @{ id = 'snow'; day = '24.webp'; night = '25.webp'; thumbX = 1080; thumbY = 280 }
)

function Read-Painting([string]$file) {
  $stream = [IO.File]::OpenRead($file)
  try {
    $frame = [Windows.Media.Imaging.BitmapDecoder]::Create($stream, 'PreservePixelFormat', 'OnLoad').Frames[0]
  } finally { $stream.Close() }
  if ($frame.Format -ne [Windows.Media.PixelFormats]::Bgra32) {
    $frame = New-Object Windows.Media.Imaging.FormatConvertedBitmap($frame, [Windows.Media.PixelFormats]::Bgra32, $null, 0)
  }
  return $frame
}

function Save-Png($bitmap, [string]$file) {
  $encoder = New-Object Windows.Media.Imaging.PngBitmapEncoder
  $encoder.Frames.Add([Windows.Media.Imaging.BitmapFrame]::Create($bitmap))
  $stream = [IO.File]::Create($file)
  try { $encoder.Save($stream) } finally { $stream.Close() }
}

# A PNG painting: cropped to the scene's size from `shift` columns, colours on 6 bits.
function Save-Trimmed([string]$file, [int]$shift, [string]$target) {
  $bitmap = Read-Painting $file
  $crop = New-Object Windows.Media.Imaging.CroppedBitmap($bitmap, (New-Object Windows.Int32Rect($shift, 0, $W, $H)))
  $stride = $W * 4
  $pixels = New-Object byte[] ($stride * $H)
  $crop.CopyPixels($pixels, $stride, 0)
  [HorizonPixels]::SixBits($pixels)
  $out = [Windows.Media.Imaging.BitmapSource]::Create($W, $H, 96, 96, [Windows.Media.PixelFormats]::Bgra32, $null, $pixels, $stride)
  Save-Png $out $target
}

foreach ($p in $Pairs) {
  foreach ($phase in 'day', 'night') {
    $file = Join-Path $Source $p[$phase]
    $ext = [IO.Path]::GetExtension($file).ToLower()
    $target = Join-Path $Out "$($p.id)-$phase$ext"
    if ($ext -eq '.png') {
      $shift = if ($phase -eq 'night' -and $p.shift) { $p.shift } else { 0 }
      Save-Trimmed $file $shift $target
    } else {
      Copy-Item $file $target -Force
    }
  }

  $day = Read-Painting (Join-Path $Source $p.day)
  $x = [Math]::Max(0, [Math]::Min($W - $ThumbSide, $p.thumbX - [int]($ThumbSide / 2)))
  $y = [Math]::Max(0, [Math]::Min($H - $ThumbSide, $p.thumbY - [int]($ThumbSide / 2)))
  $square = New-Object Windows.Media.Imaging.CroppedBitmap($day, (New-Object Windows.Int32Rect($x, $y, $ThumbSide, $ThumbSide)))
  $k = $ThumbPx / $ThumbSide
  $thumb = New-Object Windows.Media.Imaging.TransformedBitmap($square, (New-Object Windows.Media.ScaleTransform($k, $k)))
  Save-Png $thumb (Join-Path $Out "$($p.id)-thumb.png")
  Write-Output "$($p.id): day, night and thumbnail written"
}
