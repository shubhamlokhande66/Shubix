// The app's NativeWind reads `className` on React Native's components (FE/mobile-app/nativewind-env.d.ts says so there);
// the same here, for the shared screens' type check
import "react-native";
declare module "react-native" {
  interface ViewProps { className?: string }
  interface TextProps { className?: string }
  interface PressableProps { className?: string }
}
