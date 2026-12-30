param(
  [string]$SourceLogo = "assets\logo-512.png",
  [string]$AndroidRes = "android\app\src\main\res"
)

Add-Type -AssemblyName System.Drawing

if (-not (Test-Path $SourceLogo)) {
  throw "Source logo not found: $SourceLogo"
}
if (-not (Test-Path $AndroidRes)) {
  throw "Android res folder not found: $AndroidRes"
}

$bgColor = [System.Drawing.ColorTranslator]::FromHtml("#0F172A")
$srcImg = [System.Drawing.Image]::FromFile((Resolve-Path $SourceLogo))

function Save-ResizedSquare {
  param([string]$OutPath, [int]$Size, [double]$LogoScale = 1.0, [bool]$RoundClip = $false)
  $dir = Split-Path -Parent $OutPath
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }

  $bmp = New-Object System.Drawing.Bitmap($Size, $Size)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  if ($RoundClip) {
    $g.Clear([System.Drawing.Color]::Transparent)
    $gp = New-Object System.Drawing.Drawing2D.GraphicsPath
    $gp.AddEllipse(0, 0, $Size, $Size)
    $g.SetClip($gp)
  } else {
    $g.Clear($bgColor)
  }

  $drawSize = [int][Math]::Round($Size * $LogoScale)
  $offset = [int][Math]::Floor(($Size - $drawSize) / 2)
  $g.DrawImage($srcImg, $offset, $offset, $drawSize, $drawSize)

  $g.Dispose()
  $bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

function Save-Splash {
  param([string]$OutPath, [int]$Width, [int]$Height)
  $dir = Split-Path -Parent $OutPath
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force -Path $dir | Out-Null }

  $bmp = New-Object System.Drawing.Bitmap($Width, $Height)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.Clear($bgColor)

  $minDim = [Math]::Min($Width, $Height)
  $logoSize = [int][Math]::Round($minDim * 0.34)
  $x = [int][Math]::Floor(($Width - $logoSize) / 2)
  $y = [int][Math]::Floor(($Height - $logoSize) / 2)
  $g.DrawImage($srcImg, $x, $y, $logoSize, $logoSize)

  $g.Dispose()
  $bmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $bmp.Dispose()
}

$densities = @{
  "mipmap-mdpi"    = @{ legacy = 48;  fg = 108 }
  "mipmap-hdpi"    = @{ legacy = 72;  fg = 162 }
  "mipmap-xhdpi"   = @{ legacy = 96;  fg = 216 }
  "mipmap-xxhdpi"  = @{ legacy = 144; fg = 324 }
  "mipmap-xxxhdpi" = @{ legacy = 192; fg = 432 }
}

foreach ($d in $densities.Keys) {
  $sizes = $densities[$d]
  Save-ResizedSquare (Join-Path $AndroidRes "$d\ic_launcher.png") $sizes.legacy 1.0 $false
  Save-ResizedSquare (Join-Path $AndroidRes "$d\ic_launcher_round.png") $sizes.legacy 1.0 $true
  Save-ResizedSquare (Join-Path $AndroidRes "$d\ic_launcher_foreground.png") $sizes.fg 0.66 $false
}

$splashes = @(
  @{ folder = "drawable";               w = 480;  h = 320  },
  @{ folder = "drawable-port-mdpi";     w = 320;  h = 480  },
  @{ folder = "drawable-port-hdpi";     w = 480;  h = 800  },
  @{ folder = "drawable-port-xhdpi";    w = 720;  h = 1280 },
  @{ folder = "drawable-port-xxhdpi";   w = 960;  h = 1600 },
  @{ folder = "drawable-port-xxxhdpi";  w = 1280; h = 1920 },
  @{ folder = "drawable-land-mdpi";     w = 480;  h = 320  },
  @{ folder = "drawable-land-hdpi";     w = 800;  h = 480  },
  @{ folder = "drawable-land-xhdpi";    w = 1280; h = 720  },
  @{ folder = "drawable-land-xxhdpi";   w = 1600; h = 960  },
  @{ folder = "drawable-land-xxxhdpi";  w = 1920; h = 1280 }
)

foreach ($sp in $splashes) {
  Save-Splash (Join-Path $AndroidRes "$($sp.folder)\splash.png") $sp.w $sp.h
}

$srcImg.Dispose()
Write-Host "Generated Android launcher icons and splash screens from $SourceLogo"
