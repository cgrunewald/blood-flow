Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| network | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 6.8 | 0.2 | 0.1 | 293.3 | 1040 |
| network | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 3.4 | 1.2 | 0.3 | 206.3 | 71 |
| network | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 2.0 | 0.3 | 0.1 | 96.8 | 127 |
| network | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 3.7 | 0.2 | 0.1 | 293.3 | 1040 |
| network | 1000 | 1 | zoom | rf-visible | 16.7 | 16.8 | 16.8 | 3.1 | 1.4 | 0.6 | 206.3 | 71 |
| network | 1000 | 1 | zoom | bf | 16.7 | 16.7 | 16.8 | 2.3 | 0.7 | 0.4 | 96.8 | 127 |
| network | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 8.9 | 2.9 | 2.2 | 293.3 | 1040 |
| network | 1000 | 1 | drag | rf-visible | 16.7 | 16.7 | 16.8 | 3.6 | 1.5 | 0.4 | 206.3 | 71 |
| network | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.7 | 1.0 | 0.4 | 96.8 | 127 |
