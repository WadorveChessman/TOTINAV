export interface PortNpcActor {
  id: string;
  name: string;
  role: 'commercant' | 'commercante' | 'pecheur' | 'marin' | 'mecanicien' | 'constructeur' | 'agent' | 'passager';
  roleLabel: string;
  x: number;
  y: number;
  shirtColor: string;
  hatColor?: string;
  dialogue: string;
  actionTab?: 'MARKET' | 'WORKSHOP' | 'MISSIONS' | 'EQUIPMENT';
}

export interface PortCaptainActor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // -1 left, 1 right
  walkCycle: number;
  moving: boolean;
}

export function createPortNpcs(portName: string, hasWorkshop: boolean): PortNpcActor[] {
  const npcs: PortNpcActor[] = [
    {
      id: 'agent',
      name: 'Agent Ti-Marc',
      role: 'agent',
      roleLabel: 'Agent portuaire',
      x: 520,
      y: 235,
      shirtColor: '#0284c7',
      hatColor: '#0f172a',
      dialogue: `Byenvini nan pò ${portName} ! Vérifiez vos gilets, votre carburant et le bulletin météo avant d’appareiller.`,
      actionTab: 'MISSIONS',
    },
    {
      id: 'commercante',
      name: 'Madan Sara Rose',
      role: 'commercante',
      roleLabel: 'Commerçante',
      x: 245,
      y: 210,
      shirtColor: '#ec4899',
      hatColor: '#f59e0b',
      dialogue: `Nou gen diri, pwa ak lwil fre ! Les prix bougent entre la Tortue et la Grande Terre.`,
      actionTab: 'MARKET',
    },
    {
      id: 'pecheur',
      name: 'Pêcheur Joseph',
      role: 'pecheur',
      roleLabel: 'Pêcheur',
      x: 685,
      y: 275,
      shirtColor: '#10b981',
      hatColor: '#d97706',
      dialogue: `Fais attention aux récifs devant la passe : par houle forte, prends-les au large et garde la proue face aux vagues.`,
    },
    {
      id: 'passager',
      name: 'Famille Pierre-Louis',
      role: 'passager',
      roleLabel: 'Passagers',
      x: 390,
      y: 265,
      shirtColor: '#f97316',
      dialogue: `Kapitèn, nous avons des paniers pour Port-de-Paix. Nous comptons sur une navigation prudente !`,
      actionTab: 'MISSIONS',
    },
  ];

  if (hasWorkshop) {
    npcs.push({
      id: 'mecanicien',
      name: 'Mèt Fritz',
      role: 'constructeur',
      roleLabel: 'Constructeur & Mécanicien',
      x: 130,
      y: 260,
      shirtColor: '#eab308',
      dialogue: `Mon chantier entretient coques en bois et hors-bord modernes. Ne pars jamais avec une coque fissurée !`,
      actionTab: 'WORKSHOP',
    });
  }

  return npcs;
}

export function renderPortPromenade(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  captain: PortCaptainActor,
  npcs: PortNpcActor[],
  nearbyNpcId: string | null,
  portName: string,
  timeSec: number
): void {
  // Scale virtual 800x360 scene cleanly to canvas dimensions
  const sx = width / 800;
  const sy = height / 360;
  ctx.save();
  ctx.scale(sx, sy);

  // Sky & distant Tortuga hills
  const sky = ctx.createLinearGradient(0, 0, 0, 175);
  sky.addColorStop(0, '#0c4a6e');
  sky.addColorStop(1, '#38bdf8');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 800, 175);

  // Distant mountain silhouette
  ctx.fillStyle = '#14532d';
  ctx.beginPath();
  ctx.moveTo(0, 165);
  ctx.quadraticCurveTo(150, 75, 320, 145);
  ctx.quadraticCurveTo(510, 62, 680, 130);
  ctx.lineTo(800, 155);
  ctx.lineTo(800, 175);
  ctx.lineTo(0, 175);
  ctx.closePath();
  ctx.fill();

  // Coastal market stalls & wooden houses
  const awningColors = ['#dc2626', '#f59e0b', '#0284c7', '#16a34a'];
  for (let i = 0; i < 4; i++) {
    const bx = 65 + i * 175;
    ctx.fillStyle = '#fef3c7';
    ctx.fillRect(bx, 118, 92, 56);
    ctx.fillStyle = awningColors[i];
    ctx.beginPath();
    ctx.moveTo(bx - 8, 120);
    ctx.lineTo(bx + 100, 120);
    ctx.lineTo(bx + 92, 138);
    ctx.lineTo(bx, 138);
    ctx.closePath();
    ctx.fill();
  }

  // Harbor stone/sand promenade
  ctx.fillStyle = '#d6c39c';
  ctx.fillRect(0, 174, 800, 108);

  // Wooden dock pier & turquoise water in foreground
  const sea = ctx.createLinearGradient(0, 282, 0, 360);
  sea.addColorStop(0, '#0d9488');
  sea.addColorStop(1, '#0c4a6e');
  ctx.fillStyle = sea;
  ctx.fillRect(0, 282, 800, 78);

  // Animated water shimmer
  ctx.strokeStyle = 'rgba(224, 242, 254, 0.45)';
  ctx.lineWidth = 2;
  for (let w = 0; w < 6; w++) {
    const wx = ((w * 145 + timeSec * 22) % 820) - 20;
    const wy = 302 + (w % 3) * 18;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx + 42, wy);
    ctx.stroke();
  }

  // Wooden jetty planks
  ctx.fillStyle = '#78350f';
  ctx.fillRect(320, 265, 160, 48);
  ctx.strokeStyle = '#451a03';
  ctx.lineWidth = 1.5;
  for (let px = 328; px < 480; px += 14) {
    ctx.beginPath();
    ctx.moveTo(px, 265);
    ctx.lineTo(px, 313);
    ctx.stroke();
  }

  // Port signpost
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(18, 132, 118, 24);
  ctx.fillStyle = '#fbbf24';
  ctx.font = '600 12px sans-serif';
  ctx.fillText(portName.toUpperCase(), 26, 148);

  // Draw NPCs with idle sway animation
  for (const npc of npcs) {
    const bob = Math.sin(timeSec * 2.5 + npc.x) * 1.5;
    drawHumanSprite(ctx, npc.x, npc.y + bob, npc.shirtColor, npc.hatColor, 0, false);

    // Highlight ring if captain is nearby
    if (npc.id === nearbyNpcId) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(npc.x, npc.y + 16, 18, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(npc.x - 44, npc.y - 44, 88, 16);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '500 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(npc.roleLabel, npc.x, npc.y - 32);
  }

  // Draw Player Captain with walk cycle animation
  drawHumanSprite(
    ctx,
    captain.x,
    captain.y,
    '#1e3a8a',
    '#f8fafc',
    captain.walkCycle,
    captain.moving
  );
  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 10px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('Kapitèn', captain.x, captain.y - 34);

  ctx.restore();
}

function drawHumanSprite(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  shirtColor: string,
  hatColor: string | undefined,
  walkCycle: number,
  moving: boolean
): void {
  const legSwing = moving ? Math.sin(walkCycle * 10) * 5 : 0;
  // Shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y + 16, 10, 4, 0, 0, Math.PI * 2);
  ctx.fill();

  // Legs
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 3, y + 4);
  ctx.lineTo(x - 3 - legSwing, y + 15);
  ctx.moveTo(x + 3, y + 4);
  ctx.lineTo(x + 3 + legSwing, y + 15);
  ctx.stroke();

  // Torso
  ctx.fillStyle = shirtColor;
  ctx.beginPath();
  ctx.roundRect(x - 7, y - 10, 14, 16, 4);
  ctx.fill();

  // Head
  ctx.fillStyle = '#5c3a21';
  ctx.beginPath();
  ctx.arc(x, y - 16, 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Hat/Cap
  if (hatColor) {
    ctx.fillStyle = hatColor;
    ctx.beginPath();
    ctx.arc(x, y - 19, 6.5, Math.PI, 0);
    ctx.fill();
    ctx.fillRect(x - 8, y - 19, 16, 2.5);
  }
}
