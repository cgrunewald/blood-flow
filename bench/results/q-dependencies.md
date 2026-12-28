Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| dependencies | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 7.8 | 0.2 | 0.1 | 308.2 | 1020 |
| dependencies | 1000 | 1 | pan | rf-visible | 16.7 | 16.7 | 16.8 | 2.8 | 1.1 | 0.1 | 199.6 | 63 |
| dependencies | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 1.2 | 0.3 | 0.0 | 96.5 | 85 |
| dependencies | 1000 | 1 | zoom | rf | 16.7 | 16.8 | 16.8 | 4.6 | 0.1 | 0.1 | 308.2 | 1020 |
| dependencies | 1000 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 2.7 | 1.3 | 0.2 | 199.6 | 63 |
| dependencies | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 1.8 | 0.6 | 0.3 | 96.5 | 85 |
| dependencies | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 9.0 | 3.1 | 2.3 | 308.2 | 1020 |
| dependencies | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 3.2 | 1.3 | 0.3 | 199.6 | 63 |
| dependencies | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.5 | 0.9 | 0.3 | 96.5 | 85 |
