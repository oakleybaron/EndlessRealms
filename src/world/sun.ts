// world/sun.ts — Sun direction: drives terrain shading, shadows and building light in both views.

export const L3={x:-.52,y:-.6,z:.6};{const n=Math.hypot(L3.x,L3.y,L3.z);L3.x/=n;L3.y/=n;L3.z/=n;}
export const LXY=Math.hypot(L3.x,L3.y),SHX=-L3.x/LXY,SHY=-L3.y/LXY; // shadows fall away from the sun
