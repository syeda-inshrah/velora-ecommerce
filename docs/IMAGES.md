# Image record

Every picture in `public/images` was modelled and path-traced for this project by `assets/studio/studio.py`. There are no stock photos, third-party models or pictures of real products.

- `products/<slug>.webp` and `<slug>-detail.webp`: two views of each of the 12 fictional products.
- `day/l-00` to `l-13`: the home table over one day, for wide screens. `day/p-00` to `p-05`: the same table for tall screens.

To render again, use Python 3.10 with `bpy==4.0.0` (from `https://download.blender.org/pypi/`) and Pillow:

```bash
python assets/studio/studio.py stills OUT/stills
python assets/studio/studio.py day OUT/day --frames 14
python assets/studio/studio.py day OUT/day --frames 6 --portrait
node scripts/export-images.mjs OUT/stills OUT/day
```

Finished files are skipped, so an interrupted run can be repeated. Add `--draft` for quick small versions.
