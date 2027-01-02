---
'expo-image-picker': patch
---

[iOS] Fix Apple ProRAW photos picked from the library being returned as DNG data in a `.jpg` file with the `image/jpeg` type. An image whose type the picker can't return as is is now converted to JPEG, keeping its metadata and color profile. If that conversion fails, the picker now rejects instead of returning the URI of a file it didn't write.
