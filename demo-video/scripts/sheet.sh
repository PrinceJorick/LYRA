#!/usr/bin/env bash
# sheet.sh in.mp4 out.png t1 t2 ... : frame-exact grabs (n = round(t*60)) tiled 4 wide
in=$1; out=$2; shift 2; sel=""; for t in "$@"; do n=$(python3 -c "print(round($t*60))"); sel="${sel:+$sel+}eq(n\,$n)"; done
ffmpeg -loglevel error -y -i "$in" -vf "select='$sel',scale=480:-1,tile=4x$(( ($#+3)/4 ))" -fps_mode passthrough -frames:v 1 "$out"
