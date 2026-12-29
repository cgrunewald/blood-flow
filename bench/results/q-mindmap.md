Chromium 159.0.8154.112, 3 runs per row, 1280x800 window, hardware GPU.

| diagram | nodes | zoom | scenario | variant | frame p50 ms | p95 | p99 | main thread ms/frame | script | style+layout | load ms | DOM nodes |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| mindmap | 1000 | 1 | pan | rf | 16.7 | 16.7 | 16.8 | 7.3 | 0.1 | 0.1 | 265.7 | 1000 |
| mindmap | 1000 | 1 | pan | rf-visible | 16.7 | 16.8 | 16.8 | 2.8 | 0.9 | 0.1 | 194.6 | 33 |
| mindmap | 1000 | 1 | pan | bf | 16.7 | 16.8 | 16.8 | 2.2 | 0.3 | 0.1 | 126.6 | 60 |
| mindmap | 1000 | 1 | zoom | rf | 16.7 | 16.7 | 16.8 | 4.5 | 0.2 | 0.1 | 265.7 | 1000 |
| mindmap | 1000 | 1 | zoom | rf-visible | 16.7 | 16.7 | 16.8 | 2.4 | 1.0 | 0.2 | 194.6 | 33 |
| mindmap | 1000 | 1 | zoom | bf | 16.7 | 16.8 | 16.8 | 2.2 | 0.7 | 0.3 | 126.6 | 60 |
| mindmap | 1000 | 1 | drag | rf | 16.7 | 16.8 | 16.8 | 6.7 | 2.1 | 1.5 | 265.7 | 1000 |
| mindmap | 1000 | 1 | drag | rf-visible | 16.7 | 16.7 | 16.8 | 3.1 | 1.4 | 0.2 | 194.6 | 33 |
| mindmap | 1000 | 1 | drag | bf | 16.7 | 16.8 | 16.8 | 2.6 | 1.0 | 0.3 | 126.6 | 60 |
