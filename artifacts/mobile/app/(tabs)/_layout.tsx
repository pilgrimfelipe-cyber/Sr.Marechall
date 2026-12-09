import React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { isLiquidGlassAvailable } from 'expo-glass-effect';
import { Tabs } from 'expo-router';
import { Icon, Label, NativeTabs } from 'expo-router/unstable-native-tabs';
import { Redirect } from 'expo-router';
import { useAuth } from '@clerk/expo';

// ─── Gamer Discipline UI — dock flutuante estilo vidro ───────────────────────
// Paleta: fundo do dock rgba(25,30,62,0.80), borda rgba(255,255,255,0.12),
// ativo ciano #00D2FF, inativo branco translúcido, botão central em
// gradiente roxo #6C5CE7 → ciano #00D2FF.

// ─── iOS 26 — liquid glass native tabs ───────────────────────────────────────
// O NativeTabs é o visual nativo de vidro do iOS 26 e não aceita o dock
// flutuante customizado — por isso ele segue como está. O dock abaixo
// vale para Android, iOS mais antigo e web.

function NativeTabLayout() {
  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <Icon sf={{ default: 'house', selected: 'house.fill' }} />
        <Label>Início</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="ai">
        <Icon sf={{ default: 'sparkles', selected: 'sparkles' }} />
        <Label>IA</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="habits">
        <Icon sf={{ default: 'checkmark.circle', selected: 'checkmark.circle.fill' }} />
        <Label>Hábitos</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="journal">
        <Icon sf={{ default: 'book.closed', selected: 'book.closed.fill' }} />
        <Label>Diário</Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="more">
        <Icon sf={{ default: 'person.circle', selected: 'person.circle.fill' }} />
        <Label>Mais</Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

// ─── Dock flutuante — Android / iOS mais antigo / web ─────────────────────────
// Abas visíveis no dock: Início, Comodoro, Fotos & IA (botão central
// elevado) e Perfil. As rotas Hábitos e Diário continuam existindo —
// elas só não aparecem no dock e seguem acessíveis dentro de Perfil.
// A aba "Comodoro" reaproveita a tela de hábitos como ponto de entrada:
// tocar nela abre a tela /comodoro (rota que já existe fora das abas).

function ClassicTabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: '#00D2FF',
        tabBarInactiveTintColor: 'rgba(237,238,255,0.55)',
        tabBarLabelStyle: {
          fontSize: 11,
          fontFamily: 'Inter_600SemiBold',
        },
        tabBarItemStyle: {
          paddingVertical: 4,
        },
        tabBarStyle: {
          position: 'absolute',
          bottom: 18,
          left: 16,
          right: 16,
          height: 68,
          borderRadius: 34,
          backgroundColor: 'rgba(25,30,62,0.80)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.12)',
          borderTopWidth: 1,
          elevation: 8,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.3,
          shadowRadius: 16,
        },
        tabBarBackground: () => (
          <BlurView
            intensity={80}
            tint="dark"
            style={[StyleSheet.absoluteFill, { borderRadius: 34, overflow: 'hidden' }]}
          />
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Início',
          tabBarIcon: ({ color }) => <Feather name="home" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="habits"
        options={{
          title: 'Comodoro',
          // Aba de atalho: abre a tela do Comodoro (rota fora das abas).
          // A tela de Hábitos continua existindo e é acessível por Perfil.
          href: '/comodoro',
          tabBarIcon: ({ color }) => <Feather name="shield" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="ai"
        options={{
          title: 'Fotos & IA',
          tabBarButton: (props) => {
            const selected = props.accessibilityState?.selected;
            return (
              <Pressable
                onPress={props.onPress}
                onLongPress={props.onLongPress}
                testID={props.testID}
                accessibilityState={props.accessibilityState}
                accessibilityRole="button"
                accessibilityLabel="Fotos e IA"
                style={[props.style, dockCentral.wrap]}
              >
                <LinearGradient
                  colors={['#6C5CE7', '#00D2FF']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[dockCentral.circle, selected ? dockCentral.circleSelected : null]}
                >
                  <Feather name="camera" size={24} color="#FFFFFF" />
                </LinearGradient>
                <Text style={dockCentral.label}>Fotos & IA</Text>
              </Pressable>
            );
          },
        }}
      />
      <Tabs.Screen
        name="journal"
        options={{
          title: 'Diário',
          // Rota preservada, fora do dock — acessível dentro de Perfil.
          href: null,
          tabBarIcon: ({ color }) => <Feather name="book" size={22} color={color} />,
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'Perfil',
          tabBarIcon: ({ color }) => <Feather name="user" size={22} color={color} />,
        }}
      />
    </Tabs>
  );
}

const dockCentral = StyleSheet.create({
  wrap: {
    marginTop: -18,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 0,
  },
  circle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.35,
    shadowRadius: 8,
  },
  circleSelected: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  label: {
    fontSize: 10,
    fontFamily: 'Inter_600SemiBold',
    color: 'rgba(237,238,255,0.85)',
    marginTop: 3,
  },
});

// ─── Export ───────────────────────────────────────────────────────────────────

export default function TabLayout() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) return null;
  if (!isSignedIn) return <Redirect href={'/(auth)/sign-in' as any} />;
  if (isLiquidGlassAvailable()) {
    return <NativeTabLayout />;
  }
  return <ClassicTabLayout />;
}
