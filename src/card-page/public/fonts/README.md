# Card page fonts

`inter-latin-wght-normal.woff2` is the Inter variable font (latin subset, normal style, weight axis only). It is copied by hand from an npm package, not installed as a dependency.

- Package: `@fontsource-variable/inter`
- Version: 5.3.2
- Source: https://registry.npmjs.org/@fontsource-variable/inter/-/inter-5.3.2.tgz (file `package/files/inter-latin-wght-normal.woff2`)
- Tarball integrity (from the npm registry, checked on download): `sha512-uCZvVMkXSHx/ZIfx4ahVFFH1iyI+Lm2utPI5X12NXXfoAjWBm50tC6N9clm5vBrAl0Fm0sa5Vrnr1qYGcEs67A==`
- sha256 of the woff2 (`shasum -a 256`): `7607354f1c7c3affaa83d5efbc70b35528d5f4a9d2976f5537c21a5ffc9caa90`
- License: SIL Open Font License 1.1, in `Inter-OFL.txt` (the package's `LICENSE`)

The card page serves it from its own site at `/card/v1/fonts/`, so the `font-src 'self'` rule in `src/card-page/headers.ts` covers it. To update it, download a newer tarball, copy the same file and the license, and update this file's version and hashes.
