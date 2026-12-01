import { ChartColumn, Clock, FileText, Heart, House } from 'lucide-react-native';
import { Tabs } from 'expo-router';
import React from 'react';
import { type ColorValue } from 'react-native';
import { LyraTabBar, TabBlurProvider } from '../../components/motion/TabBar';
import { useTheme } from '../../theme/useTheme';

const icon = (Icon: typeof House) =>
  function TabIcon({ color, size }: { color: ColorValue; size: number }) {
    return <Icon size={size} color={color as string} />;
  };

export default function TabsLayout() {
  const c = useTheme();
  return (
    <TabBlurProvider>
      <Tabs
        tabBar={(props) => <LyraTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          freezeOnBlur: true,
          tabBarActiveTintColor: c.primary,
          tabBarInactiveTintColor: c.textMuted,
          sceneStyle: { backgroundColor: c.background },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: icon(House) }} />
        <Tabs.Screen name="history" options={{ title: 'History', tabBarIcon: icon(Clock) }} />
        <Tabs.Screen name="insights" options={{ title: 'Insights', tabBarIcon: icon(ChartColumn) }} />
        <Tabs.Screen name="reports" options={{ title: 'Reports', tabBarIcon: icon(FileText) }} />
        <Tabs.Screen name="care" options={{ title: 'Care', tabBarIcon: icon(Heart) }} />
      </Tabs>
    </TabBlurProvider>
  );
}
