Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| grid | 1000 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 7.6 | 0.1 | 0.1 | 286.2 | 1000 |
| grid | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 2.7 | 0.8 | 0.1 | 192.7 | 54 |
| grid | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 2.0 | 0.4 | 0.1 | 117.0 | 88 |
| grid | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 5.1 | 0.2 | 0.1 | 286.2 | 1000 |
| grid | 1000 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 2.6 | 1.0 | 0.2 | 192.7 | 54 |
| grid | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 2.2 | 0.7 | 0.3 | 117.0 | 80 |
| grid | 1000 | 1 | drag | rf | 16.7 | 16.7 | 16.8 | 9.3 | 2.6 | 2.1 | 286.2 | 1000 |
| grid | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 4.1 | 1.7 | 0.4 | 192.7 | 72 |
| grid | 1000 | 1 | drag | bf | 16.7 | 16.7 | 16.8 | 2.6 | 1.0 | 0.3 | 117.0 | 100 |
