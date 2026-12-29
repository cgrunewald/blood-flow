Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| deep | 1000 | 1 | pan | rf | 16.7 | 16.8 | 16.8 | 4.1 | 0.1 | 0.0 | 182.3 | 1008 |
| deep | 1000 | 1 | pan | rf-visible | 16.7 | 16.7 | 16.8 | 1.6 | 0.6 | 0.1 | 138.1 | 33 |
| deep | 1000 | 1 | pan | bf | 16.7 | 16.7 | 16.8 | 1.5 | 0.3 | 0.1 | 110.6 | 56 |
| deep | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 2.5 | 0.1 | 0.1 | 182.3 | 1008 |
| deep | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 1.8 | 1.0 | 0.2 | 138.1 | 33 |
| deep | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 1.7 | 0.6 | 0.3 | 110.6 | 56 |
| deep | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 5.6 | 2.2 | 0.9 | 182.3 | 1008 |
| deep | 1000 | 1 | drag | rf-visible | 16.7 | 16.8 | 16.8 | 3.1 | 1.5 | 0.2 | 138.1 | 33 |
| deep | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.5 | 1.0 | 0.3 | 110.6 | 56 |
