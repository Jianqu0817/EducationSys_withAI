# 小Z：Live2D 拆层草稿 v0

从课堂现用的 [中性立绘](../../../web/public/assets/personas/zhipu_xiaoz/sprites/neutral.webp) 拆出可编辑的可见像素层。原画 **1024 × 1536**；草稿保持姿态、服装和画布，不替换课堂素材。

- [下载六层 PSD](./xiaoz-neutral-layers-v0.psd)：左右狐耳、睡眼面罩和蕾丝、颈铃、外露教杆、其余可见部分。图层独立，原位合成与中性立绘的可见像素逐像素一致。
- [看分解预览](./xiaoz-neutral-cut-preview.jpg)：下排是从 PSD 读回来的实际拆件。脸部三个白框只标出了要重绘的区位，不是眼球、眼睑或嘴形图层。
- [编辑切线](./neutral-cut-v0.json)：坐标单位是中性图的像素，`screen left/right` 按观看者的左右命名；列表靠前的部件优先占用交叠像素，右耳内的 Z 徽章留在底层。

## 第一次建模先做什么

1. **先做胸像表情。** 在 PSD 中补齐刘海下的脸、耳根和发丝。把每只眼拆成眼白、虹膜、瞳孔/高光与上下眼睑线；补上闭眼线、张嘴时的口腔/唇线与被盖住的皮肤。现有点板差分可以看动作，不能直接把脸或手贴进中性帧。
2. **进 Cubism 后验证眨眼、视线、发声。** 用 Photoshop 保存合并了线稿和剪贴的 sRGB 8-bit PSD，再在 Cubism 创建 ArtMesh 与变形器；先绑定 `ParamEyeLOpen`、`ParamEyeROpen`、`ParamEyeBallX/Y`、`ParamMouthOpenY` 和 `ParamBreath`，再做表情与物理。把教杆转动放在后面：需要补画握杆下的裙面、被手遮住的杆柄，并拆开上臂、前臂和手。
3. 用已授权的 Cubism Editor 导出 `.moc3`、`.model3.json` 和材质，并按 [课堂资产规范](../../../docs/LIVE2D_ASSET_SPEC.md) 导入角色工坊。本机未发现 Cubism Editor / Core；这个 PSD 尚未在 Cubism 中导入或绑定。

要从原图与切线重建一份未修稿，在仓库根目录运行：

```powershell
uv run --no-project tools/prepare_xiaoz_live2d.py --output-dir artifacts/xiaoz-cut
```

脚本会把生成的 PSD 重新读回并检查画布、图层和合成像素。使用新输出目录，避免覆盖已手工补绘的 PSD。

Live2D 官方参考：[原画拆件](https://docs.live2d.com/en/cubism-editor-tutorials/psd/)、[PSD 保存要求](https://docs.live2d.com/en/cubism-editor-manual/precautions-for-psd-data/)。
