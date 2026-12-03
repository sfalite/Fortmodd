# Local vendored runtime

The installer `Install-Rapier-Local.cmd` creates `rapier2d-deterministic-compat/runtime/` here.
The bulky upstream `dist/` folder is deliberately not shipped in this ZIP: the installer copies
only the JavaScript/MJS files, WebAssembly binary and TypeScript declarations needed at runtime,
excluding source maps and the duplicate CommonJS bundle. Run the installer before importing the
project into GitHub/modd.io.
