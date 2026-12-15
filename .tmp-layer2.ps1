$css = Get-Content .output/chrome-mv3/assets/tailwind-tBIK-JAZ.css -Raw
$u = $css.IndexOf('@layer utilities')
$b = $css.IndexOf('@layer base')
"utilities=$u base=$b utilitiesBeforeBase=$($u -lt $b)"
$css.Substring([Math]::Max(0,$b-40), 220)
