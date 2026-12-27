/**
 * @file Extension Distribution Packaging Script
 * @description
 * Bundles production Chrome Web Store / Add-on store artifacts into a clean,
 * reproducible .zip archive inside `dist/`. Excludes development tools, tests,
 * documentation source files, and Git metadata.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const manifestPath = path.join(rootDir, 'manifest.json');

if (!fs.existsSync(manifestPath)) {
  console.error('Error: manifest.json not found in', rootDir);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const version = manifest.version || '2.0.0';
const zipName = `amazon-sponsor-blocker-v${version}.zip`;
const zipPath = path.join(distDir, zipName);

// Ensure dist directory exists
if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

// Remove previous zip if exists
if (fs.existsSync(zipPath)) {
  fs.unlinkSync(zipPath);
}

const filesToInclude = [
  'manifest.json',
  'rules.json',
  'content.css',
  'content.js',
  'background.js',
  'popup.html',
  'popup.css',
  'popup.js',
  'icons'
];

// Verify all files exist before bundling
filesToInclude.forEach(file => {
  const filePath = path.join(rootDir, file);
  if (!fs.existsSync(filePath)) {
    console.error(`Missing expected artifact: ${file}`);
    process.exit(1);
  }
});

console.log(`Packaging Amazon Sponsor Blocker v${version}...`);

try {
  execSync(`zip -r -q "${zipPath}" ${filesToInclude.join(' ')}`, {
    cwd: rootDir,
    stdio: 'inherit'
  });

  const stats = fs.statSync(zipPath);
  const sizeKb = (stats.size / 1024).toFixed(2);

  console.log(`\nSuccessfully created extension package:`);
  console.log(`  Artifact: dist/${zipName}`);
  console.log(`  Size:     ${sizeKb} KB`);
  console.log(`  Location: ${zipPath}\n`);
} catch (error) {
  console.error('Packaging failed:', error.message);
  process.exit(1);
}
