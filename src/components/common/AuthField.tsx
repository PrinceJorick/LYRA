import { Eye, EyeOff } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';
import { radius, space, TOUCH } from '../../theme/colors';
import { useTheme } from '../../theme/useTheme';

/** Sign-in field: leading icon, filled inset well, and an eye button that shows or hides a password. */
export function AuthField({ icon, label, secure, ...input }: TextInputProps & { icon: React.ReactNode; label: string; secure?: boolean }) {
  const c = useTheme();
  const [shown, setShown] = useState(false);
  const [focus, setFocus] = useState(false);
  return (
    <View style={[styles.well, { backgroundColor: c.inset, borderColor: focus ? c.primary : 'transparent' }]}>
      {icon}
      <TextInput
        accessibilityLabel={label}
        placeholder={label}
        placeholderTextColor={c.textMuted}
        secureTextEntry={secure && !shown}
        autoCapitalize="none"
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={[styles.input, { color: c.text }]}
        {...input}
      />
      {secure ? (
        <Pressable accessibilityRole="button" accessibilityLabel={shown ? 'Hide password' : 'Show password'} hitSlop={8} onPress={() => setShown(!shown)} style={styles.eye}>
          {shown ? <EyeOff size={20} color={c.textMuted} /> : <Eye size={20} color={c.textMuted} />}
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  well: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 54, paddingLeft: space.lg, paddingRight: space.sm, borderRadius: radius.md, borderWidth: 1.5 },
  input: { flex: 1, fontSize: 16, minHeight: TOUCH },
  eye: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
});
