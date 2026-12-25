# The crowd

All CC Attribution (https://creativecommons.org/licenses/by/4.0/): commercial use is fine, the credit must stay on the site (about.html#credits).
Renderpeople's models are also marked NoAI: do not feed their pictures to an image generator.

- Carla Rigged 001 by Renderpeople: https://sketchfab.com/3d-models/carla-rigged-001-rigged-3d-business-women-acf520f450d14dd799f98a6fede3edf5
- Claudia Rigged 002 by Renderpeople: https://sketchfab.com/3d-models/claudia-rigged-002-3d-rigged-business-women-c659bd0accab47c6bbe390cf822a2b92
- Eric Rigged 001 by Renderpeople: https://sketchfab.com/3d-models/eric-rigged-001-rigged-3d-business-man-a46bc9f67aaa415bb4f3241eef900e7f
- Nathan Animated 003 by Renderpeople: https://sketchfab.com/3d-models/nathan-animated-003-walking-3d-man-143a2b1ea5eb4385ae90a73657aca3bc
- Sophia Animated 003 by Renderpeople: https://sketchfab.com/3d-models/sophia-animated-003-animated-3d-woman-dc448c3be0e74f96a55fb475a13433cf
- Manuel Animated 001 by Renderpeople: https://sketchfab.com/3d-models/manuel-animated-001-3d-dancing-man-e65e0fef4e0743868c8d5bff36d61116
- Rumba Dancing- female character by Domuk: https://sketchfab.com/3d-models/rumba-dancing-female-character-c2c0d8ee445648e6bcd1cee20b496f5f
- Rigged T-Pose Human Male w 50 Face Blendshapes by mikealger: https://sketchfab.com/3d-models/rigged-t-pose-human-male-w-50-face-blendshapes-cc7e4596bcd145208a6992c757854c07
- Mixed Adult Male by iduntthinkso: https://sketchfab.com/3d-models/mixed-adult-male-959e9362c0174bc4a7f065f207524906
- Patrycja by Zizian1987: https://sketchfab.com/3d-models/patrycja-8a302e8653fb4ca4b936882db1223823

The downloaded models go in `mixamo/sketchfab/` (not in git, about 200 MB).

## Making them again
1. `clips.py` (in Blender) samples the Mixamo moves, `moves.py` writes the shared `crowd_moves.glb`.
2. `rig.py` (in Blender) gives a skeleton to the two people who came without one (patrycja, mixed).
3. `extract.py` (in Blender) reads a person, `person.py` writes their `p_<name>.glb`.
4. `outfits.py` dyes the clothes: `p_<name>_<number>.webp`.
5. `pack.py` makes each finished .glb smaller to download (also used for `robot.glb`).

Files in `cloud-club/models` are cached by browsers for a year: after changing one, bump its `?v=` in club.js.
