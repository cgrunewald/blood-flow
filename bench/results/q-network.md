Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| network | 1000 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 6.9 | 0.2 | 0.1 | 309.7 | 1040 |
| network | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 3.5 | 1.3 | 0.3 | 213.0 | 71 |
| network | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 2.0 | 0.4 | 0.1 | 124.6 | 127 |
| network | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 4.0 | 0.3 | 0.1 | 309.7 | 1040 |
| network | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 3.7 | 1.7 | 0.7 | 213.0 | 71 |
| network | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 2.5 | 1.0 | 0.5 | 124.6 | 127 |
| network | 1000 | 1 | drag | rf | 16.7 | 16.7 | 16.8 | 8.9 | 2.8 | 2.3 | 309.7 | 1040 |
| network | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 4.2 | 1.8 | 0.5 | 213.0 | 71 |
| network | 1000 | 1 | drag | bf | 16.7 | 16.7 | 16.8 | 2.9 | 1.1 | 0.4 | 124.6 | 127 |
