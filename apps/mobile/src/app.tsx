// The tutor on a phone, laid out like the Claude app: the chat and the board are two pages side by side (swipe left
// on the chat for the board; swipe right from the board's left edge for the chat), and a sidebar under them that the
// pushed screen slides off of, with rounded corners (swipe right on the chat, or the ☰ button). Settings is an iOS sheet.
// On a wide screen the board and the chat sit side by side.
// Same Session as the web app (libs/core via @tutor/react's useSession), with the native store, fetch and speech.
import { useEffect, useMemo, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Animated, Image, Keyboard, LayoutAnimation, Modal, PanResponder, Platform, Pressable, StatusBar, StyleSheet, View, useColorScheme, useWindowDimensions, type ScrollViewInstance } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { Skia } from "@shopify/react-native-skia";
import { PAGE_SHAPES, type PageShape } from "@tutor/core/board.ts";
import { useSession } from "@tutor/react/useSession.ts";
import Board from "./board.tsx";
import Chat from "./chat.tsx";
import { API, keyedFetch, ownKey, pauseSpeech, speak, store } from "./platform.ts";
import Settings from "./settings.tsx";
import Sidebar from "./sidebar.tsx";
import Splash from "./splash.tsx";
import { Glass, Icon, Tap } from "./ui.tsx";
import { setHandFace } from "./skia-surface.ts";
import { applyTheme, C, themed, type Appearance, type Paper } from "./theme.ts";

const HAND = require("../assets/fonts/Excalifont-Latin.woff2");
const EDGE = 28; // the board's left strip a swipe back to the chat starts on (the rest of the board draws)

type Screen = "chat" | "board";

export default function App() {
  return <SafeAreaProvider><Main /></SafeAreaProvider>;
}

// the keyboard's height (0: closed); the chat lays out round it itself (no KeyboardAvoidingView), with the
// keyboard's own animation curve on iOS
function useKeyboard() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios", ease = (d?: number) => ios && LayoutAnimation.configureNext({ duration: d || 250, update: { type: "keyboard" } });
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => { ease(e.duration); setH(e.endCoordinates.height); });
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (e) => { ease(e.duration); setH(0); });
    return () => { show.remove(); hide.remove(); };
  }, []);
  return h;
}

function Main() {
  const insets = useSafeAreaInsets(), kb = useKeyboard();
  // appearance: the learner's choice (kept on the device), "system" follows the phone. Applied before the screens render
  const [look, setLook] = useState<Appearance>("system"), system = useColorScheme();
  useEffect(() => { void AsyncStorage.getItem("tutor.appearance").then((v) => v === "light" || v === "dark" ? setLook(v) : undefined); }, []);
  const choose = (v: Appearance) => { setLook(v); void AsyncStorage.setItem("tutor.appearance", v); };
  const [paper, setPaper] = useState<Paper>("dots"); // the board's background, kept on the device
  useEffect(() => { void AsyncStorage.getItem("tutor.paper").then((v) => v === "grid" || v === "lines" || v === "plain" ? setPaper(v) : undefined); }, []);
  const choosePaper = (v: Paper) => { setPaper(v); void AsyncStorage.setItem("tutor.paper", v); };
  const dark = look === "dark" || (look === "system" && system === "dark");
  applyTheme(dark);
  const [screen, setScreen] = useState<Screen>("chat");
  const [side, setSide] = useState(false), [settings, setSettings] = useState(false), [paging, setPaging] = useState(false);
  const [intro, setIntro] = useState(true);
  const [holding, setHolding] = useState(false); // a finger on the mic: no page swipe
  const [focus, setFocus] = useState<{ key: string; n: number }>();
  const { width } = useWindowDimensions(), wide = width >= 900, sideW = Math.min(width - 72, 330);
  // the voice always reads a lesson as it plays (pause and stop are on the board)
  const session = useSession(() => ({ endpoint: `${API}/lesson`, answer: `${API}/answer`, store, storeKey: "tutor", fetch: keyedFetch, speak, pauseSpeech }));
  useEffect(() => { void AsyncStorage.getItem("tutor.shape").then((v) => PAGE_SHAPES.includes(v as PageShape) && session.setShape(v as PageShape)); }, [session]); // the page shape (Settings)
  useEffect(() => { void ownKey.load(); }, []);
  useEffect(() => { // Excalifont for the hand-drawn text; until it loads (or if this Skia cannot read woff2) a system hand face stands in
    Skia.Data.fromURI(Image.resolveAssetSource(HAND).uri).then((d) => setHandFace(Skia.Typeface.MakeFreeTypeFaceFromData(d))).catch(() => undefined);
  }, []);

  // one native horizontal scroll view holds the sidebar, the chat and the board side by side, snapping to each. Native
  // so it plays well with the chat's own vertical scrolling (iOS locks a drag to one direction; a JS pan here lost every
  // drag that moved a little up or down to the chat's scroll view). x drives the looks: the sidebar stays put under
  // the sliding screen and fades, the screen dims while the sidebar shows. The board draws with one finger, so on the
  // board the pager is locked and a strip on its left edge drags back to the chat
  const pager = useRef<ScrollViewInstance>(null), x = useRef(new Animated.Value(sideW)).current;
  const at = { side: 0, chat: sideW, board: sideW + width } as const;
  const settle = (to: number) => { if (__DEV__) console.log(`[pager] settled at ${Math.round(to)}`); const t = to < sideW / 2 ? "side" : to < sideW + width / 2 ? "chat" : "board"; setSide(t === "side"); if (t !== "side") setScreen(t); setPaging(false); };
  const move = (t: "side" | Screen, animated = true) => { if (__DEV__) console.log(`[pager] to ${t} (x ${at[t]}, ref ${!!pager.current})`); Keyboard.dismiss(); pager.current?.scrollTo({ x: at[t], animated }); if (!animated) settle(at[t]); else { setSide(t === "side"); if (t !== "side") setScreen(t); } };
  const go = (t: Screen) => move(t), showSide = (on: boolean) => move(on ? "side" : screen);
  // the chat answers first and the lesson waits; when a waiting lesson is drawn (Draw, Play, "draw it"), show the board.
  // Only that change counts: loading the saved board or a hot reload never jumps
  const waiting = session.lessons.filter((l) => session.held(l.key)).map((l) => l.key), heldBefore = useRef<string[]>([]);
  useEffect(() => {
    if (!wide && heldBefore.current.some((k) => session.lessons.some((l) => l.key === k) && !session.held(k))) go("board");
    heldBefore.current = waiting;
  }, [waiting.join(), wide]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = useRef({ sideW, width }); live.current = { sideW, width };
  const edge = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => setPaging(true),
    onPanResponderMove: (_, g) => pager.current?.scrollTo({ x: live.current.sideW + live.current.width - Math.max(0, g.dx), animated: false }),
    onPanResponderRelease: (_, g) => { const back = g.vx > 0.4 || g.dx > live.current.width / 2; pager.current?.scrollTo({ x: live.current.sideW + (back ? 0 : live.current.width), animated: true }); setScreen(back ? "chat" : "board"); setPaging(false); },
  }), []);

  const chat = <Chat session={session} top={wide ? 0 : insets.top} bottom={wide ? 0 : kb || insets.bottom} onMenu={() => showSide(true)} onBoard={() => go("board")} onHold={setHolding} />;
  const fade = x.interpolate({ inputRange: [0, sideW], outputRange: [1, 0], extrapolate: "clamp" });
  return (
    <View style={s.app} onStartShouldSetResponderCapture={(e) => { if (__DEV__) console.log(`[touch] at ${Math.round(e.nativeEvent.pageX)},${Math.round(e.nativeEvent.pageY)} screen=${screen} side=${side} flipTop=${insets.top + 4} w=${width}`); return false; }}>
      <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
      <Animated.ScrollView ref={pager} horizontal showsHorizontalScrollIndicator={false} bounces={false} directionalLockEnabled
        scrollEnabled={!holding && (side || screen === "chat")} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
        snapToOffsets={wide ? [0, sideW] : [0, sideW, sideW + width]} decelerationRate="fast" disableIntervalMomentum
        contentOffset={{ x: sideW, y: 0 }} scrollEventThrottle={16}
        onLayout={() => pager.current?.scrollTo({ x: at[side ? "side" : screen], animated: false })}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x } } }], { useNativeDriver: true })}
        onScrollBeginDrag={() => setPaging(true)}
        onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}>
        {/* the sidebar: moved along with the scroll so it stays at the screen's left edge, under the screen */}
        <Animated.View style={{ width: sideW, opacity: fade, transform: [{ translateX: x.interpolate({ inputRange: [0, sideW], outputRange: [0, sideW], extrapolate: "clamp" }) }] }}>
          <Sidebar session={session} screen={screen} top={insets.top} bottom={insets.bottom}
            onGo={go} onLesson={(key) => { session.draw(key); setFocus({ key, n: (focus?.n ?? 0) + 1 }); go("board"); }} onPlay={(key) => { go("board"); void session.replay([key]); }} onSettings={() => setSettings(true)} onClose={() => showSide(false)} />
        </Animated.View>
        {/* the screens: rounded like the phone's own corners, so they look the same in place and read as cards when moved */}
        {wide ? (
          <View style={[s.page, s.wide, { width, paddingTop: insets.top, paddingBottom: kb || insets.bottom }]}>
            <View style={s.panel}><Board session={session} paper={paper} onMenu={() => showSide(true)} focus={focus} /></View>
            <View style={{ width: 400 }}>{chat}</View>
            <Animated.View style={[StyleSheet.absoluteFill, s.scrim, { opacity: fade }]} pointerEvents={side ? "auto" : "none"}><Pressable style={{ flex: 1 }} accessibilityLabel="Close the sidebar" onPress={() => showSide(false)} /></Animated.View>
          </View>
        ) : <>
          <View style={[s.page, { width }]}>
            {chat}
            <Animated.View style={[StyleSheet.absoluteFill, s.scrim, { opacity: fade }]} pointerEvents={side ? "auto" : "none"}><Pressable style={{ flex: 1 }} accessibilityLabel="Close the sidebar" onPress={() => showSide(false)} /></Animated.View>
          </View>
          <View style={[s.page, { width }]}>
            <Board session={session} paper={paper} active={screen === "board" || paging} top={insets.top} bottom={kb || insets.bottom} onMenu={() => showSide(true)} focus={focus} />
            <View style={[s.edge, { top: insets.top + 64, bottom: insets.bottom + 90 }]} {...edge.panHandlers} />
          </View>
        </>}
      </Animated.ScrollView>
      {/* chat <-> board: one button above the pager, not inside it (a button inside the paged scroll view lost its
          touches), in the same place on both screens */}
      {!wide && !side && (
        <Glass style={[s.flip, { top: insets.top + 4 }]} radius={27}>
          <Tap label={screen === "board" ? "Back to the chat" : "Show the board"} style={s.flipTap} onPress={() => go(screen === "board" ? "chat" : "board")}>
            <Icon name={screen === "board" ? "chat" : "canvas"} size={24} />
          </Tap>
        </Glass>
      )}
      <Modal visible={settings} presentationStyle="pageSheet" animationType="slide" onRequestClose={() => setSettings(false)}>
        <Settings session={session} look={look} onLook={choose} paper={paper} onPaper={choosePaper} onClose={() => setSettings(false)} />
      </Modal>
      {intro && <Splash onDone={() => setIntro(false)} />}
    </View>
  );
}

const s = themed(() => StyleSheet.create({
  app: { flex: 1, backgroundColor: C.base },
  page: { height: "100%", backgroundColor: C.base, borderRadius: 48, overflow: "hidden", borderCurve: "continuous" },
  scrim: { backgroundColor: "rgba(0,0,0,0.08)" },
  edge: { position: "absolute", left: 0, width: EDGE },
  flip: { position: "absolute", right: 14, width: 54, height: 54 },
  flipTap: { width: 54, height: 54, borderRadius: 27 },
  wide: { flex: 1, flexDirection: "row", gap: 10, paddingHorizontal: 10 },
  panel: { flex: 1, borderRadius: 26, borderWidth: 1, borderColor: C.border, overflow: "hidden", backgroundColor: C.surface },
}));
