Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dependencies | 1000 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 7.5 | 0.1 | 0.1 | 324.5 | 1020 |
| dependencies | 1000 | 1 | pan | rf-visible | 16.7 | 16.7 | 16.8 | 3.1 | 1.2 | 0.1 | 210.9 | 63 |
| dependencies | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 2.0 | 0.5 | 0.0 | 124.6 | 85 |
| dependencies | 1000 | 1 | zoom | rf | 16.7 | 16.8 | 16.8 | 4.9 | 0.2 | 0.1 | 324.5 | 1020 |
| dependencies | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 3.1 | 1.5 | 0.2 | 210.9 | 63 |
| dependencies | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 2.2 | 0.8 | 0.3 | 124.6 | 85 |
| dependencies | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 8.6 | 2.6 | 2.4 | 324.5 | 1020 |
| dependencies | 1000 | 1 | drag | rf-visible | 16.7 | 16.7 | 16.8 | 3.3 | 1.4 | 0.4 | 210.9 | 63 |
| dependencies | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.6 | 1.0 | 0.3 | 124.6 | 85 |
