"""Cloud garden. The lawn is z=0. Negative levels belong to the lower terraces."""
from blocks import *

def terrain():
    rows=[(-6,2),(-8,6),(-9,7),(-10,8),(-10,8),(-10,9),(-10,9),
          (-10,9),(-10,9),(-9,9),(-9,9),(-8,8),(-7,6),(-5,3)]
    rng={}
    for j,(left,right) in enumerate(rows,-7):
        for i in range(left,right+1):
            x,y=(i+.5)*1.4,(j+.5)*1.4
            pool=(-6<=j<=-3 and (1 if j!=-3 else 2)<=i<=(6 if j!=-6 else 5))
            if pool: z=-4.32
            elif i>=6 and 0<=j<=3:z=2.25
            elif -2<=j<=5 and -8<=i<=5 and not (i==5 and j==-2):z=0
            elif (i<2 and j>=-6 and i>=-9 and j<2) or (i<1 and j==-7):z=-2.35
            else:z=choice([-3.85,-3.6,-3.2,-2.8]) if j<0 else choice([-1.8,-1.4,-.9])
            if j==-7 and i in [-6,-5,0,1,2]:z=-4.04
            if j==-6 and i in [-8,-7]:z=-3.68
            rng[i,j]=z
            use('Basalt')
            factor=abs((i+.5)/10)**2+abs((j+.5)/7)**2
            bottom=min(z-1.55, -9.1+factor*3.34+rand(-1.18,.8))
            height=z-(.35 if pool else 1.1)
            while height>bottom+.01:
                gap=min(rand(1.12,2.14),height-bottom)
                if height-gap-bottom<.65: gap=height-bottom
                w=rand(1.27,1.51) if height<-4.3 else 1.41
                b(x,y,height-gap/2,w,w,gap,choice(stone[:5] if height<-4.4 else stone),bev=.027)
                height-=gap
            if pool:
                use('Lagoon')
                b(x,y,z-.2,1.4,1.4,.4,choice(['2f9bcc','2789bc','217dbc','3898c8','227eb2']),m='Pond')
                continue
            use('Turf')
            b(x,y,z-.69,1.4,1.4,.83,choice(['ad693d','945c3d','965636','b27047']))
            b(x,y,z-.19,1.402,1.402,.38,choice(['92b933','a0bf35','99bd38','b0c738','84b239']))
            if (j==-2 and 2<=i<=4) or (j>=-2 and -6<=i<5 and j<5) or (-5<=j<=-3 and -5<=i<1) or z>0:continue
            use('Meadow')
            if random()<.18: shrub(x,y,z,rand(.5,.95),random()<.4)
            if random()<.13:
                for k in range(3):
                    h=rand(.12,.37)
                    b(x+rand(-.36,.36),y+rand(-.29,.29),z+h/2,h*1.3,h,h,choice(stone))
            else:
                for k in range(randint(1,4)):
                    b(x+rand(-.55,.55),y+rand(-.54,.54),z+.014,rand(.07,.32),.14,.035,choice(['c4ce4b','719d30','d9cd57']))
    for i,j in [(-9,-3),(-8,0),(1,4),(8,-3),(-5,5),(4,5)]:
        use('Tree_%s_%s'%(i,j))
        tree((i+.5)*1.4,(j+.5)*1.4,rng[i,j],{(-9,-3):.69,(-8,0):.67,(1,4):1.17,(8,-3):.5,(-5,5):.56,(4,5):.46}[i,j])
    use('Stairs')
    for k in range(7):
        t=(7-k)/7
        b(-4.2,-3-k*.4,-2.35+(t*2.35-.30)/2,2.75,.42,t*2.35-.30,'edbe8a')
        b(5.6+.2+k*.4,2.8,(2.25-t*2.25+.30)/2,.42,2.76,2.25-t*2.25+.30,'dca572')
    use('Paths')
    def path(x,y,n,s,z=0,rot=0):
        with at((x,y,z),rot):
            for i in range(n):
                for j in (-1,1):
                    b(i*s,j*.45,rand(.016,.026),s-.009,.899,.052,choice(['deb570','dfaa61','edc178','e2b56b']))
                for j in (-1,1):
                    b(i*s+rand(-.26,.24),j*.99,.024,rand(.23,.61),rand(.21,.33),.046,choice(['d4b45a','c3bd43']))
    path(-6,-.8,10,.88)
    path(-3.35,-1.99,5,.89,rot=pi/2)
    path(1.75,-.12,4,.89,rot=pi/2)
    path(2.64,2.78,4,.83)
    path(-4.2,-6.04,2,.83,-2.35,-pi/2)
    path(-5.04,-6.72,4,.86,-2.35,pi)
    for x,y,z,s in [(-8.1,-1.22,0,1.1),(1.93,-1.9,0,.91),(-7.1,2,0,1.4),(4.45,4.78,0,.86),
                    (1.2,-4.95,-2.35,.72),(-6,-5.9,-2.35,.8),(-10,-6.25,-2.35,.92),(-1,-7.6,-2.35,.73),
                    (11.2,-3.46,-3.2,.91),(-.27,4.73,0,.97)]:
        if x==11.2:z=rng[8,-3]
        shrub(x,y,z,s,True)
    # Broken rim of scree with overhanging sod.
    for i,j,z in [(-9,-6,-4.88),(-7,-7,-5.21),(-4,-8,-5.02),(-3,-8,-4.96),
                  (-1,-8,-3.63),(0,-8,-4.65),(5,-7,-4.13),(7,-6,-3.68),
                  (6,-2,-2.52),(7,-1,-.82),(8,-1,-1.23),(9,-1,-2.55)]:
        if (i,j) in rng and z<=rng[i,j]:continue
        use('Crags')
        x,y=(i+.5)*1.4,(j+.5)*1.4
        b(x,y,z-.98,1.41,1.41,1.56,choice(stone))
        b(x,y,z-.19,1.42,1.42,.38,choice(green))
        if random()<.6:shrub(x,y,z,rand(.48,.69))
    use('Hedgerow')
    for x,y,z in [(-5.88,-3.29,-2.35),(-7.1,-3.2,-2.35),(-2.1,-3.4,-2.35),
                  (4.5,1.36,0),(-8.48,1.88,0),(-.49,.45,0),(8.98,-1,-2.52)]:
        shrub(x,y,z,.68)
    for x,y,z in [(-.82,-7.2,-2.35),(-9.28,-5.29,-2.35),(-6.59,.35,0),(3.12,1.13,0),
                  (1.38,-1.92,0),(-7.31,-4.18,-2.35),(-5.93,6.44,0)]:
        for k in range(5):
            h=rand(.21,.38)
            dx,dy=x+rand(-.27,.29),y+rand(-.26,.32)
            b(dx,dy,z+h/2,.036,.036,h,'559330')
            b(dx,dy,z+h,.122,.125,.105,choice(['ffcb2d','fff7df','fe7254']))
    return rng

def fence(x,y,z,n,span,angle=0):
    with at((x,y,z),angle):
        for k in range(n+1):
            b(span*k,0,.46,.17,.17,.92,wood)
            b(span*k,0,.91,.223,.223,.09,honey)
            if k<n:
                for h in (.31,.69): b(span*(k+.5),0,h,span,.102,.124,oak)

def observatory():
    use('Lookout')
    with at((11.17,2.8,2.25)):
        for i in range(14):
            b(0,-2.41+i*.37,.127,5.18,.365,.22,choice(['ba6d34','cc8744','d58d44']))
        for x in (-2.43,2.43): b(x,0,.12,.31,5.19,.26,wood)
        fence(-2.42,-2.4,.24,4,1.21)
        fence(2.42,-2.4,.24,4,1.2,pi/2)
        fence(-2.42,2.4,.24,4,1.21)
        for side in (-1,1):
            fence(-2.42,side*2.4,.24,1,1,-side*pi/2)
            lamp(2.4,side*2.4,1.18,.65)
        for x in (-1.55,1.55):
            for y in (.35,1.76):
                b(x,y,1.43,.22,.22,2.42,oak)
                b(x,y,.48,.32,.32,.41,wood)
                beam((x,y,2.03),(x*.65,y,2.57),.16,honey)
            lamp(x,1.04,1.19,.95)
        for y in (.36,1.76):b(0,y,2.55,3.98,.24,.24,honey)
        for i in range(10): b(i*.42-1.89,1.04,2.76,.405,2.49,.18,oak if i%3 else honey)
        b(0,.93,2.18,1.45,.12,.47,wood)
        for i in range(5):
            b((i-2)*.23,.86,2.18,.091,.056,.09,white,pi/4,'Lantern')
        for i in range(3):
            a=i*2*pi/3
            beam((.88*cos(a),.99+.88*sin(a),2.85),(0,.99,3.96),.13,oak)
            cyl(.88*cos(a),.99+.88*sin(a),2.91,.12,.115,iron)
        cyl(0,.99,3.99,.27,.27,iron)
        with at((0,.99,4.26),(0,-.33,-.75)):
            for xx,length,r,col in [(-1.21,.44,.12,iron),(-.9,.44,.2,'ede9de'),(-.6,.18,.24,iron),(.17,1.42,.305,'fff6e7'),(.99,.32,.39,iron),(1.18,.12,.402,brass),(1.25,.05,.31,'4fa8d1'),(0,.21,.33,iron)]:
                cyl(xx,0,0,r,length,col,(0,pi/2,0),16,'Copper')
            cyl(.31,0,.42,.079,.67,iron,(0,pi/2,0))
            b(.31,0,.31,.12,.1,.21,brass)

def cottage():
    use('Cottage')
    with at((-3.35,1.44,0)):
        b(0,2.71,1.76,6.53,5.42,3.5,'eec188')
        b(0,2.71,.25,6.7,5.58,.5,'755346')
        pts=[(x,y,z) for y in [0,5.42] for x,z in [(-3.27,3.45),(3.27,3.45),(0,5.7)]]
        mesh(pts,[(0,1,2),(3,5,4),(0,3,4,1),(1,4,5,2),(2,5,3,0)],'e9b778')
        for y in (0,5.42):
            for x in (-3.22,3.22):b(x,y,1.8,.29,.3,3.6,'95552d')
            b(0,y,3.31,6.61,.23,.22,oak)
        for x in (-3.32,3.32):
            for i in range(7):
                b(x,.36+i*.79,.35,.24,.77,.52,choice(stone))
            b(x,2.71,3.33,.26,5.69,.31,wood)
        def window(x,y,h,w,d,n=2,a=0):
            with at((x,y,h),a):
                b(0,0,0,w+.21,.15,d+.22,wood)
                b(0,-.09,0,w,.06,d,white,m='Window')
                for i in range(n+1):
                    b((i/n-.5)*w,-.16,0,.085,.12,d+.12,oak)
                b(0,-.16,.17,w,.08,.072,oak)
                b(0,-.105,-d/2-.075,w+.44,.39,.135,'cf884c')
                b(0,-.115,d/2+.079,w+.31,.27,.12,oak)
                light((0,-.44,0),51*w,'ff9e36',.8)
        window(-3.29,2.58,1.94,2.84,1.45,4,-pi/2)
        window(3.29,2.58,1.94,2.84,1.45,4,pi/2)
        for x in (-2.12,2.12):
            window(x,-.035,1.98,1.23,1.38)
            window(x,5.46,1.98,1.52,1.38,a=pi)
        window(0,-.02,4.17,.79,.85)
        b(0,-.05,1.57,1.82,.28,2.92,wood)
        b(0,-.193,1.52,1.466,.024,2.598,white,m='Window')
        for i in range(6):
            use('PorchDoorLeft' if i<3 else 'PorchDoorRight')
            b((i-2.5)*.248,-.251,1.52,.244,.085,2.62,choice(['875035','925835','985c3c']))
        for sign,side in [(-1,'Left'),(1,'Right')]:
            use('PorchDoor'+side)
            for z in (.6,2.37):
                b(sign*.552,-.303,z,.369,.056,.12,iron)
            b(sign*.158,-.316,1.48,.101,.075,.34,iron)
            b(sign*.158,-.387,1.5,.106,.11,.184,brass,m='Copper')
        use('Cottage')
        b(0,-.33,.11,2.05,.95,.22,'dbc3a2')
        b(0,-.23,3.04,2.34,.72,.19,honey, (.11,0,0))
        for x in (-1.17,1.17):
            b(x,-.085,2.24,.27,.21,.55,toast)
            b(x,-.22,2.24,.245,.25,.37,white,m='Lantern')
            for z in (2.01,2.47):b(x,-.22,z,.324,.34,.09,iron)
            light((x,-.5,2.27),31,'ff9b2c',.36)
        for x in (-2.44,2.54):
            planter(x,-.52,0,1.04)
        for i in range(5):
            planter(-3.88,.64+i*1.02,0,rand(.62,.84))
        for x in [-3.37,3.37]:
            for i in range(5):
                b(x,.33+i*1.19,3.03,.54,.18,.22,wood)
        use('Slate')
        for sign in (-1,1):
            for y in (-.39,5.83):
                beam((0,y,5.71),(sign*3.93,y,3.05),.32,wood,.34)
            for row in range(7):
                dx=(row+.57)*.555
                for i in range(9):
                    b(sign*dx,-.214+i*.731,5.985-dx*.676+rand(-.022,.022),.799,.723,.18,
                      choice(['384262','475170','424c6c','353f60','48516b','3d4868']),
                      (0,sign*.56,0),bev=.026)
            for i in range(7):
                dx=(i+.52)*.559
                for y in (-.608,6.028):
                    b(dx*sign,y,5.9-dx*.677,.69,.18,.28,'4a4d65',(0,sign*.594,0))
        for i in range(10):
            cyl(0,-.385+.69*i,5.99,.233,.685,'53586f',(pi/2,0,0),8)
        for i in range(6):
            b(-1.57,4.48,4.85+.268*i,.77,.81,.268,choice(['995541','b26745','a15b38']))
        b(-1.57,4.48,6.41,.97,1.04,.22,'decaba')
        b(-1.57,4.48,6.525,.62,.66,.04,toast)

def waterfall():
    use('Rill')
    for x,y,w,d in [(4.65,-2.15,2.1,1.36),(4.68,-.93,1.83,1.43),(4.9,.04,1.37,.89)]:
        b(x,y,.032,w,d,.103,'48b8eb',m='Pond')
    for x,y in [(3.43,-2.32),(3.57,-1.52),(4.22,.22),(4.9,.49),(5.43,.5),(5.81,-1.52),(3.66,-.52)]:
        shrub(x,y,0,.72)
    for z,y,w in [(-1.89,-3.59,2.22),(-3.32,-4.36,2.48)]:
        b(4.66,y,(z-4.4)/2,w,1.6,z+4.4,'586c87')
    use('Cascade')
    for i,(y,z,h,w) in enumerate([(-2.82,.104,1.94,1.96),(-4.07,-1.77,1.55,2.17),(-4.98,-3.22,1.1,2.42)]):
        for k in range(5):
            x=4.66+(k-2)*w/5
            c=choice(['60c2fc','369cee','67d3ff','49adf5'])
            depth=rand(.48,.78)
            b(x,y,z-h/2,w/5+.009,depth,h,c,m='Pond',bev=.05)
            b(x,y-.49,z-h,w/5+.016,1.69,.28,'5ecafa',m='Pond',bev=.04)
            b(x,y-depth/2-.012,z-h*.45,rand(.032,.082),.039,rand(.23,.77)*h,'c3f4ff')
            for _ in range(3):
                s=rand(.13,.39)
                b(x+rand(-.15,.15),y-rand(.35,.83),z-h+.15,s,s,s,choice(['e0faff','acf0ff','86dffa']))
    light((4.5,-6,-1.7),105,'7beaff',1.3)
    light((3.3,-4,-.4),44,'92dbff',1.05)
    use('Waterlilies')
    for x,y,s in [(2.38,-5.8,.63),(3.05,-6.9,.92),(7.1,-5.3,.57),(6.85,-6.18,.81),(4.86,-7.57,.59),(5.7,-6.67,.415)]:
        b(x,y,-4.24,s,s*.78,.12,'95c544')
        if s>.8:
            b(x,y,-4.12,.28,.24,.14,'ffb9be')
            b(x,y,-4.03,.12,.1,.07,'ffda67')
    for k in range(44):
        b(rand(2.08,8.36),rand(-8.2,-4.7),-4.303,rand(.09,.39),.044,.03,'93dff2')

def build():
    terrain()
    use('Railings')
    fence(-8.96,-2.46,0,3,1.08)
    fence(-2.63,-2.46,0,4,1.13)
    fence(6.33,-.24,0,2,1.03)
    fence(-10.76,1.25,0,4,1.19,pi/2)
    use('Fireflies')
    for x,y,z in [(-5.96,-2.29,0), (2.48,-2.31,0),(-1.51,-6.57,-2.35),(-8.67,-5.94,-2.35),(6.13,.27,0),(1.1,3.66,0),(-7.87,4.61,0)]:
        lamp(x,y,z,1.03)
    cottage()
    observatory()
    waterfall()
    use('Clouds')
    for x,y,z,s in [(-18,0,4,1.3),(-13,7,1,1),(-3,20,5,1.1),(9,16,.2,1.34),(13,-4,7,.93),
                    (-19,6,-8,1.62),(-18,-4,-13,2),(8,-12,-9,2.6),(22,1,-6,2.1),(-4,4,-15,2.6),
                    (-18,-9,-6,.78),(11,-15,-2,.9),(-28,6,-6,1.54),(19,2,1,.77),(0,20,-9.5,2)]:
        cloud(x,y,z,s)
    return {}
