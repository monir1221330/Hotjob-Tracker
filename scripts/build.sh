#!/usr/bin/env bash
set -euo pipefail

project_root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
dist_root="$project_root/dist"

rm -rf "$dist_root"
mkdir -p "$dist_root/server" "$dist_root/.openai"
cp "$project_root/worker/index.js" "$dist_root/server/index.js"
cp "$project_root/.openai/hosting.json" "$dist_root/.openai/hosting.json"

cp -r "$project_root/drizzle" "$dist_root/drizzle"
node --input-type=module - "$project_root/index.html" "$dist_root/server/index.js" <<'NODE'
import { readFileSync, appendFileSync } from 'node:fs';
const [html, worker] = process.argv.slice(2);
appendFileSync(worker, '\nconst trackerHtml = ' + JSON.stringify(readFileSync(html, 'utf8')) + ';\n');
NODE
echo "Built $dist_root"
