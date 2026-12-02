#!/usr/bin/env bash
# Full build: wearable clip → sound → 60 fps render → mux sound → output/lyra-demo.mp4
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f assets/wearable/wearable.mp4 ] || node scripts/build-wearable-video.mjs
node scripts/make-audio.mjs
npx hyperframes lint
# one worker + SwiftShader: two full renders are bit-identical (parallel/GPU capture differs by encoder-level noise)
npx hyperframes render -f 60 -q delivery --no-browser-gpu --workers 1 -o output/lyra-demo.silent.mp4
ffmpeg -loglevel error -y -i output/lyra-demo.silent.mp4 -i assets/audio/sfx-mix.wav \
  -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k -ar 48000 -t 40 -movflags +faststart output/lyra-demo.mp4
rm output/lyra-demo.silent.mp4
ffprobe -v error -count_frames -show_entries stream=codec_name,pix_fmt,width,height,r_frame_rate,nb_read_frames -show_entries format=duration -of compact output/lyra-demo.mp4
