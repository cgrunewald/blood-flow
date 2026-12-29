Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| grid | 100 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 2.5 | 0.2 | 0.1 | 108.4 | 100 |
| grid | 100 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 3.1 | 0.6 | 0.2 | 99.0 | 54 |
| grid | 100 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 1.9 | 0.3 | 0.1 | 116.3 | 100 |
| grid | 100 | 1 | zoom | rf | 16.7 | 16.8 | 16.8 | 1.7 | 0.3 | 0.1 | 108.4 | 100 |
| grid | 100 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 2.3 | 0.8 | 0.2 | 99.0 | 54 |
| grid | 100 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 1.7 | 0.4 | 0.1 | 116.3 | 100 |
| grid | 100 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 3.4 | 1.1 | 0.4 | 108.4 | 100 |
| grid | 100 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 3.4 | 1.2 | 0.4 | 99.0 | 72 |
| grid | 100 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.5 | 0.9 | 0.3 | 116.3 | 100 |
