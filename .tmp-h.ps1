$css = Get-Content .output/chrome-mv3/assets/tailwind--5rLOswQ.css -Raw
$i=$css.IndexOf('.h-9{'); if($i -ge 0){ $css.Substring($i,60) }
