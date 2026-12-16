import { Pressable } from "react-native";
import { Text } from "./Font";
/** A text-only action in the accent colour. */
export const LinkText = ({ title, onPress, className = "" }: { title: string; onPress: () => void; className?: string }) => <Pressable onPress={onPress} className={`py-1 ${className}`}><Text className="text-xs font-semibold text-accent">{title}</Text></Pressable>;
