import { Canvas, Rect } from '@shopify/react-native-skia'

const WIDTH = 160
const HEIGHT = 90

/** One coloured rectangle drawn by Skia: proof that the drawing library of the fight scene works here. */
export function SkiaSwatch() {
  return (
    <Canvas style={{ width: WIDTH, height: HEIGHT }}>
      <Rect x={0} y={0} width={WIDTH} height={HEIGHT} color="#e0563b" />
    </Canvas>
  )
}
