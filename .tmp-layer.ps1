$css = Get-Content .output/chrome-mv3/assets/tailwind--5rLOswQ.css -Raw
$u = $css.IndexOf('@layer utilities')
$b = $css.IndexOf('@layer base')
"utilities=$u base=$b utilitiesBeforeBase=$($u -lt $b)"
# also see order
$css.Substring(0,120)
