const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const inputSvg = path.join(__dirname, '../assets/brand/logo.svg');
const outputDir = path.join(__dirname, '../public/icon');

const sizes = [16, 32, 48, 96, 128, 512];

async function generateIcons() {
  for (const size of sizes) {
    const outputPath = path.join(outputDir, `${size}.png`);
    await sharp(inputSvg, { density: 300 })
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(outputPath);
    console.log(`Generated ${size}x${size} icon`);
  }
  console.log('All icons generated successfully!');
}

generateIcons().catch(console.error);