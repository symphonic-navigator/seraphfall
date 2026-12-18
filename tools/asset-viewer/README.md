# Asset viewer

Side-by-side GLB viewer (toon vs PBR, Seraphfall iso camera). Expects `chest_tripo.json` / `chest_rodin.json` next to `index.html` in the form `{"format":"glb-base64","data":"..."}`. Build them with:

```sh
uv run python -c "import base64,json,sys; json.dump({'format':'glb-base64','data':base64.b64encode(open(sys.argv[1],'rb').read()).decode()},open(sys.argv[2],'w'))" in.glb out.json
```
