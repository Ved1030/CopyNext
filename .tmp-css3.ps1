$css = Get-Content .output/chrome-mv3/assets/tailwind--5rLOswQ.css -Raw
"has_h10=" + $css.Contains(".h-10{")
"has_px4=" + $css.Contains(".px-4{")
"has_text_white=" + $css.Contains(".text-white{")
# find px-4 rule
$i=$css.IndexOf(".px-4{"); if($i -ge 0){ $css.Substring($i,60) }
