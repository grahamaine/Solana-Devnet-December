# Generates the SVG for web/public/solana-bg.webp (Solana-coloured background art).
# Usage: python3 web/scripts/gen-solana-bg.py  -> bg.svg, then render it to a 1600x900 PNG and save as WebP.
import random
random.seed(7)
def clear(x,y): return 1000<x<1450 and 50<y<400
def pt():
    while True:
        x=random.randint(0,1600); y=random.randint(0,900)
        if not clear(x,y): return x,y
W,H=1600,900
P,G,B='#9945FF','#14F195','#00C2FF'
o=[]
o.append(f'''<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs>
 <linearGradient id="sol" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="{P}"/><stop offset=".5" stop-color="{B}"/><stop offset="1" stop-color="{G}"/></linearGradient>
 <linearGradient id="solh" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{P}"/><stop offset="1" stop-color="{G}"/></linearGradient>
 <radialGradient id="gp" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{P}" stop-opacity=".9"/><stop offset="1" stop-color="{P}" stop-opacity="0"/></radialGradient>
 <radialGradient id="gg" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{G}" stop-opacity=".75"/><stop offset="1" stop-color="{G}" stop-opacity="0"/></radialGradient>
 <radialGradient id="gb" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="{B}" stop-opacity=".55"/><stop offset="1" stop-color="{B}" stop-opacity="0"/></radialGradient>
 <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="#ffffff" stroke-opacity=".05"/></pattern>
 <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
 <filter id="soft"><feGaussianBlur stdDeviation="3"/></filter>
</defs>
<rect width="{W}" height="{H}" fill="#0b0a14"/>
<rect width="{W}" height="{H}" fill="url(#grid)"/>
<ellipse cx="260" cy="620" rx="520" ry="380" fill="url(#gp)"/>
<ellipse cx="1360" cy="260" rx="520" ry="360" fill="url(#gg)"/>
<ellipse cx="820" cy="420" rx="420" ry="260" fill="url(#gb)" opacity=".5"/>
''')
# circuit lines
for _ in range(46):
    x,y=pt(); l=random.randint(60,260)
    c=random.choice([P,G,B]); horiz=random.random()<.6
    x2,y2=(x+l,y) if horiz else (x,y+l)
    x3,y3=(x2+40,y2+40)
    o.append(f'<path d="M{x} {y}L{x2} {y2}L{x3} {y3}" fill="none" stroke="{c}" stroke-opacity=".28" stroke-width="1.5"/><circle cx="{x3}" cy="{y3}" r="3.5" fill="none" stroke="{c}" stroke-opacity=".5"/>')
# hex text
for _ in range(40):
    x,y=pt()
    t=random.choice(['0x'+''.join(random.choice('0123456789abcdef') for _ in range(6)), str(random.randint(1000,99999)), 'SOL','lamports','slot '+str(random.randint(300000000,399999999)),'PDA','CPI'])
    o.append(f'<text x="{x}" y="{y}" font-family="monospace" font-size="{random.choice([11,12,14])}" fill="#ffffff" fill-opacity="{random.uniform(.12,.3):.2f}">{t}</text>')
# floating parallelograms (slanted bars)
for _ in range(26):
    x,y=pt(); w=random.randint(40,140); h=w*0.22; sk=h*0.9
    c=random.choice(['url(#solh)',P,G,B]); op=random.uniform(.25,.75)
    blur=' filter="url(#soft)"' if random.random()<.35 else ''
    o.append(f'<path d="M{x+sk} {y}H{x+w+sk}L{x+w} {y+h}H{x}Z" fill="{c}" fill-opacity="{op:.2f}" transform="rotate({random.randint(-25,25)} {x} {y})"{blur}/>')
# centre mark: three slanted bars
cx,cy=1215,165; bw,bh,sk,gap=190,36,33,19
y0=cy-(3*bh+2*gap)/2
o.append('<g filter="url(#glow)">')
for i in range(3):
    y=y0+i*(bh+gap); x=cx-bw/2
    if i==1: d=f'M{x} {y}H{x+bw}L{x+bw+sk} {y+bh}H{x+sk}Z'   # middle bar slants the other way
    else: d=f'M{x+sk} {y}H{x+bw+sk}L{x+bw} {y+bh}H{x}Z'
    o.append(f'<path d="{d}" fill="url(#sol)"/>')
o.append('</g>')
o.append(f'<text x="{cx+sk/2}" y="{cy+150}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="54" letter-spacing="10" fill="url(#solh)" filter="url(#glow)">SOLANA</text>')
o.append(f'<text x="{cx+sk/2}" y="{cy+185}" text-anchor="middle" font-family="monospace" font-size="14" letter-spacing="7" fill="#ffffff" fill-opacity=".55">DEVNET · SPENDER</text>')
o.append('</svg>')
open('bg.svg','w').write('\n'.join(o))
