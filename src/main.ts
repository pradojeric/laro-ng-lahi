import './style.css';
import * as THREE from 'three';
import { startLoop } from './core/loop';
import { InputDevice } from './core/input';
import { IsometricCamera } from './core/isometric-camera';
import { RigCamera } from './core/rig-camera';
import { SceneManager } from './core/scene-manager';
import { Hud } from './ui/hud';
import { createHub } from './hub/hub-scene';
import { GAME_FACTORIES } from './games/registry';
import { BestScores } from './core/best-scores';
import { AudioEngine } from './core/audio';
import { SettingsStore } from './core/settings';
import { MenuModals } from './ui/menu-modals';
import { MainMenu } from './ui/main-menu';
import { PauseMenu } from './ui/pause-menu';

const app = document.getElementById('app');
const hudRoot = document.getElementById('hud');
if (!app || !hudRoot) throw new Error('Missing #app or #hud element');

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
app.appendChild(renderer.domElement);

const camera = new IsometricCamera(window.innerWidth / window.innerHeight);
const rigCamera = new RigCamera(window.innerWidth / window.innerHeight);
const input = new InputDevice(renderer.domElement);

function localStore(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // Blocked by browser privacy settings.
  }
}

const store = localStore();
const settings = new SettingsStore(store);
const bests = new BestScores(store);
const audio = new AudioEngine(store);
const initialSettings = settings.get();
audio.setMusicVolume(initialSettings.musicVolume);
audio.setSfxVolume(initialSettings.sfxVolume);

const hud = new Hud(hudRoot);
const manager = new SceneManager(hud, camera, rigCamera, GAME_FACTORIES, createHub, bests, audio);

const uiClick = (): void => {
  audio.unlock();
  audio.play('click');
};

const modals = new MenuModals({
  bests,
  settings,
  audio,
  onMuteToggle: () => {
    audio.unlock();
    hud.setMuted(audio.toggleMute());
  },
  onScoresReset: () => {
    manager.refreshHub();
    mainMenu.refreshStars();
  },
  onButtonClick: uiClick,
});

hud.setOnMuteChange(() => modals.syncMuteState());

const closeMainMenu = (): void => {
  modals.close();
  mainMenu.close();
  hud.setMenuActive(false);
  manager.setMenuOpen(false);
};

const openMainMenu = (isResume: boolean): void => {
  modals.close();
  pauseMenu.close();
  hud.setMenuActive(true);
  manager.setMenuOpen(true);
  mainMenu.open(isResume);
};

const mainMenu = new MainMenu({
  bests,
  modals,
  onEnterBarangay: closeMainMenu,
  onButtonClick: uiClick,
});

const pauseMenu = new PauseMenu({
  modals,
  onResume: () => {
    modals.close();
    manager.setPauseOpen(false);
  },
  onRestart: () => {
    modals.close();
    pauseMenu.close();
    manager.restartGame();
  },
  onBackToHub: () => {
    modals.close();
    pauseMenu.close();
    manager.returnToHub();
  },
  onMainMenu: () => {
    modals.close();
    pauseMenu.close();
    manager.returnToHub();
    openMainMenu(true);
  },
  onButtonClick: uiClick,
});

hud.setMenuButton('Menu', () => {
  uiClick();
  if (manager.isInHub) {
    openMainMenu(true);
  } else {
    manager.togglePause();
  }
});

manager.setMenuCallbacks({
  onMenuRequest: () => openMainMenu(true),
  onPauseChange: (open, active) => {
    if (open && active) {
      pauseMenu.open(active);
    } else {
      modals.close();
      pauseMenu.close();
    }
  },
  onSceneChange: ({ id }) => {
    hudRoot.dataset.game = id;
    hud.setMenuButton(id === 'hub' ? 'Menu' : 'Pause');
    mainMenu.refreshStars();
  },
});

// Start in the Main Menu over the live 3D barangay.
hud.setMenuActive(true);
manager.setMenuOpen(true);
mainMenu.open(false);

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight);
  camera.resize(window.innerWidth / window.innerHeight);
  rigCamera.resize(window.innerWidth / window.innerHeight);
});

startLoop(
  (dt) => manager.fixedUpdate(dt, input.sample(manager.activeCamera)),
  (frameDt) => {
    manager.frame(frameDt, input);
    renderer.render(manager.scene, manager.activeCamera);
    input.endFrame();
  },
);
