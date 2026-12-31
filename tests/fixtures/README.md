# Test fixtures

These images exercise the local face detector and upload checks. None are
photos of the project authors; they are public-domain U.S. government
portraits or synthetic images made for the test suite.

| File | Faces | Source |
|---|---|---|
| `images/sally-ride.jpg` | 1 | Sally Ride (1984), NASA, public domain. Wikimedia Commons `File:Sally_Ride_(1984).jpg`. |
| `images/mae-jemison.jpg` | 1 | Mae Carol Jemison, NASA, public domain. Wikimedia Commons `File:Mae_Carol_Jemison.jpg`. |
| `images/neil-armstrong.jpg` | 1 | Neil Armstrong, NASA, public domain. Wikimedia Commons `File:Neil_Armstrong_pose.jpg`. |
| `images/two-faces.jpg` | 2 | Synthetic side-by-side composite of `sally-ride.jpg` and `mae-jemison.jpg`. |
| `images/no-face.jpg` | 0 | Synthetic gradient and shapes, no face. |
| `images/sally-ride.webp` | 1 | WebP conversion of `sally-ride.jpg`. |
| `images/mae-jemison.png` | 1 | PNG conversion of `mae-jemison.jpg`. |
| `images/corrupt.jpg` | — | First 20 bytes of `sally-ride.jpg` plus garbage; fails to decode. |

The 10,485,760-byte and 10,485,761-byte files used by the size checks are
built in memory at test time by padding `sally-ride.jpg` with zero bytes after
its end-of-image marker.
