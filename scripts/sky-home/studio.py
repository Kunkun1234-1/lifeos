"""Cutaway study. A shallow, layered landscape behind the glazing admits sunlight."""
from blocks import *
import residents

pecan,cream,linen='925332','ffe8c6','f3dfd4'
duvet,denim,indigo='4c6593','344870','222d49'
floor=['ce8658','d19563','ca8558','cf8a58','d69360','df9a66','d59465']

def shell():
    use('Parquet')
    b(8,4,-.234,16.22,16.25,.324,wood)
    for j in range(-8,24):
        start=0
        for width in ([2]*8 if j%2==0 else [1]+[2]*7+[1]):
            b(start+width/2,j*.5+.25,-.067,width-.003,.497,.134,choice(floor),bev=.006)
            start+=width
    for x in [-.07,16.07]:
        b(x,4,-.206,.14,16.35,.424,pecan)
    for y in [-4.08,12.08]:
        b(8,y,-.206,16,.16,.424,pecan)
    use('Plaster')
    b(4,12.115,2.22,8.23,.28,4.45,'d9b5a1')
    b(-.137,4, .47,.28,16.18,.94,'e1c5b3')
    b(-.137,-.12,2.67,.28,7.94,3.47,'e1c5b3')
    b(-.137,11.35,2.67,.28,1.56,3.47,'e1c5b3')
    b(-.137,7.21,4.18,.28,6.74,.48,'e1c5b3')
    b(.053,4,.114,.121,16,.23,wood)
    b(4,11.92,.114,8,.121,.23,wood)
    for x in (0,8):
        b(x,12,2.15,.3,.29,4.3,pecan)
    b(.042,4,4.34,.38,16.37,.26,'e9d0be')
    b(4.15,11.96,4.337,7.87,.4,.26,'e9d0be')
    b(8.059,11.574,1.615,.215,.885,3.23,'d9b5a1')
    b(8.059,11.574,3.253,.245,.903,.13,'e9d0be')
    use('Glazing')
    for y in [3.85,10.57]:
        b(.01,y,2.42,.38,.19,3.25,iron)
    for z in [1,3.9]:
        b(.05,7.21,z,.29,6.78,.16,iron)
    for i in range(1,5):
        b(.011,3.85+i*1.344,2.43,.165,.101,2.91,'293448')
    for z in [1.95,3.19]:
        b(.045,7.21,z,.166,6.75,.086,'2c3951')
    b(.17,7.21,.91,.65,7.11,.17,honey)
    use('Landscape')
    # Voxel relief on the reverse side of the window, with a separate lighting mask.
    b(-.392,7.21,2.46,.05,6.75,3.05,'65a4f1',m='Vista')
    for i in range(19):
        h=1+rand(-.43,.45)
        y=4.03+i*.355
        b(-.33,y,1+h/2,.04,.356,h,choice(['7f9cc6','92b6d4','719abd']),m='Vista')
    for i in range(22):
        h=rand(.23,.82)
        b(-.292,4.01+i*.304,1+h/2,.04,.31,h,choice(['658775','5e8963','8fa451','7da15c']),m='Vista')
    for y,h in [(4.49,2.36),(5.18,2.08),(6.7,1.68),(8.76,2.33),(9.81,2.86)]:
        b(-.247,y,(1+h)/2,.07,.134,h-1,'7a5243',m='Vista')
        for i in (-1,0,1):
            b(-.199,y+.31*i,h+rand(-.08,.1),.056,.424,rand(.52,.73),choice(['77a133','629338','54843f']),m='Vista')
        b(-.214,y,h+.37,.08,.67,.435,'9cbc4a',m='Vista')
    for y,z in [(5.32,3.41),(7.65,2.71),(8.96,3.56)]:
        b(-.317,y,z,.025,.98,.17,'e5efff',m='Vista')
        b(-.312,y+.04,z+.115,.024,.39,.27,'e5efff',m='Vista')

def table(x,y,z,w,d,h,col=pecan):
    b(x,y,z+h-.075,w,d,.15,col)
    for side in [-1,1]:
        for front in [-1,1]:
            b(x+side*(w/2-.1),y+front*(d/2-.1),z+h*.47,.129,.129,h*.94,wood)

def mug(x,y,z,c=cream):
    cyl(x,y,z+.107,.096,.207,c)
    cyl(x,y,z+.212,.078,.008,toast)
    for dz in (.06,.164): b(x+.117,y,z+dz,.091,.024,.022,c,bev=.005)
    b(x+.157,y,z+.115,.026,.023,.118,c,bev=.004)

def pile(x,y,z,n):
    for i in range(n):
        with at((x,y,z+i*.084),rand(-.17,.17)):
            c=choice(books)
            b(0,0,.042,.44,.33,.081,c,bev=.006)
            b(.006,-.01,.041,.428,.33,.051,'f2d3a0',bev=.004)

def shelf(start,y,z,width,h,rows):
    step=(h-.08)/rows
    b(start+width/2,y+.18,z+h*.5,width,.083,h,wood)
    for side in [start,start+width]:
        b(side,y,z+h*.5,.104,.48,h+.04,pecan)
    for k in range(rows+1):
        zz=z+.05+step*k
        b(start+width*.5,y,zz,width+.145,.51,.094,pecan)
        if k==rows:break
        x=start+.073
        while x<start+width-.19:
            if random() < .16 and x<start+width-.59:
                if random()<.68:pile(x+.245,y-.04,zz+.05,randint(2,4))
                else:planter(x+.25,y,zz+.05,.39)
                x+=.56
                continue
            w=rand(.073,.162)
            bh=rand(.52,.9)*(step-.11)
            d=rand(.278,.365)
            col=choice(books)
            b(x+w/2,y,zz+bh/2+.05,w-.005,d,bh,col,bev=.007)
            if random()<.59:
                for offset in [bh-.043,bh-.074]:
                    b(x+w/2,y-d/2-.002,zz+.05+offset,w*.84,.008,.012,choice([cream,brass]),bev=0)
            x+=w+.004
            if random()<.18:x+=.133

def board(x,y,z,s=1,yaw=0):
    with at((x,y,z),yaw,s):
        b(0,0,0,1.72,.123,1.41,toast)
        b(0,-.071,0,1.62,.032,1.31,'515064')
        for i,(dx,dz,w,h,col) in enumerate([(-.48,.06,.39,.59,cream),(.19,.25,.47,.389,'ecb258'),
                                             (.496,-.265,.35,.277,'9fc1df'),(-.09,-.3,.322,.41,'ffe485'),(-.365,.449,.38,.266,'e5cab8')]):
            with at((dx,-.102-i*.012,dz),(0,rand(-.09,.09),0)):
                b(0,0,0,w,.016,h,col,bev=.003)
                b(0,-.017,h/2-.04,.055,.025,.061,choice([brass,'b9472f',iron]),bev=.006)
                for j in range(3):
                    b(-w*.074,-.011,h*.1-j*.041,w*rand(.44,.71),.008,.013,'96755a',bev=.001)

def bedroom():
    use('Bed')
    b(.27,2.01,.62,.19,2.05,1.24,wood)
    b(.27,2.01,1.23,.24,2.14,.113,pecan)
    b(1.8,2.01,.345,3.17,2.016,.225,pecan)
    for x in [.45,3.18]:
        for y in [1.15,2.87]:b(x,y,.133,.18,.19,.28,wood)
    b(1.81,2.01,.57,3.06,1.91,.29,linen,bev=.059)
    b(2.54,2.013,.635,1.62,1.978,.298,denim,bev=.057)
    b(2.54,2.013,.773,1.62,1.96,.04,duvet)
    b(1.823,2.013,.769,.226,2,.09,'7488ae',bev=.037)
    for y in (1.56,2.49):
        b(.685,y,.805,.568,.812,.226,cream,(0,.16,0),bev=.079)
    b(.49,2.06,1.012,.264,.73,.539,indigo,(0,-.33,0),bev=.071)
    b(.704,3.523,.373,.89,.85,.68,pecan)
    b(.704,3.523,.733,.93,.93,.096,honey)
    for h in (.31,.58):
        b(1.15,3.524,h,.083,.789,.25,oak)
        b(1.19,3.524,h,.076,.205,.056,iron)
    use('BedLight')
    lamp(.73,3.53,.78,.744)
    use('BedPanel')
    board(.091,2.08,2.42,1.31,pi/2)
    use('WindowseatPlantA')
    planter(.728,4.66,0,.876,True)
    use('Windowseat')
    table(.71,6.7,0,.87,2.33,.877,honey)
    b(.7,6.69,.45,.7,2.09,.086,honey)
    pile(.854,6.17,.497,3)
    mug(.75,7.35,.877,'e8a339')
    planter(.7,6.09,.877,.62)
    lamp(.722,6.85,.877,.455)
    use('WindowseatPlantB')
    planter(.643,9.68,0,.893,True)
    use('Windowseat')
    pile(.775,8.63,0,4)
    for y in [4.02,5.59,7.9,8.68]:
        planter(.25,y,1,.316)

def landscape_print(x,y,z,w,h):
    with at((x,y,z)):
        b(0,0,0,w+.077,.093,h+.08,wood)
        b(0,-.05,0,w,.037,h,'617aaa')
        b(0,-.08,h*.141,.193,.027,.193,'ffe9af')
        for i in range(8):
            height=h*rand(.196,.47)
            b((i-3.5)*w/8,-.091,-h*.5+height/2,w/8,.043,height,choice(['343c60','425179','51608e']))
        b(0,-.126,-h*.419,w,.03,h*.17,'86a7c3')

def workstation():
    use('Library')
    shelf(2.95,11.701,2.51,3.11,1.58,2)
    use('LibraryTower')
    shelf(6.636,11.694,.04,1.16,3.34,5)
    planter(7.236,11.663,3.474,.586)
    use('Library')
    b(4.47,11.509,2.506,2.84,.066,.039,white,m='Sunbeam')
    light((4.48,11.303,2.471),18,'ffac44',1.32,(4.48,11.71,1.47))
    b(4.47,11.51,3.245,2.84,.044,.03,white,m='Lantern')
    light((4.48,11.32,3.21),6,'ffae45',1.4,(4.48,11.77,2.95))
    use('LibraryPrint')
    landscape_print(2.11,11.89,2.27,.52,1.05)
    landscape_print(2.731,11.89,2.27,.52,1.05)
    use('Library')
    board(.949,11.86,2.265,.782)
    use('Desk')
    table(3.5,11.15,0,5.78,1.32,1.018,oak)
    b(3.5,11.15,1.012,5.818,1.349,.096,'bf7842')
    for x in (1.19,5.796):
        b(x,11.183,.492,.91,1.079,.97,wood)
        for i in range(3):
            b(x,10.58,.195+i*.28,.845,.172,.264,'d99864')
            b(x,10.484,.262+i*.28,.269,.056,.054,toast)
    b(3.88,11.48,1.1,.668,.38,.064,iron)
    b(3.88,11.52,1.36,.151,.1,.49,iron)
    b(3.88,11.44,1.826,1.965,.124,1.026,'1c2435')
    b(3.88,11.364,1.826,1.86,.03,.915,'102039')
    b(3.88,11.345,2.21,1.854,.018,.119,'28416a')
    for j in range(13):
        x=3.087+(j%5)*.043
        for i in range(randint(2,4)):
            w=rand(.04,.325)
            b(x+w/2,11.34,2.089-j*.054,w,.013,.019,choice(['e09563','8acbdd','98e2ba','f0ce83','c6bedf']),m='LED' if i==0 else 'Clay',bev=.003)
            x+=w+.054
    for j in range(5):
        b(4.68,11.34,2.084-j*.06,.111,.016,.016,'6c8db8',bev=0)
    for j,c in enumerate(['f67d70','ffce79','9fd686']):
        b(3.046+j*.085,11.325,2.21,.052,.026,.052,c)
    light((3.925,11.268,1.84),3,'7cc6ff',.5,(3.88,10.47,1.43))
    b(3.98,10.814,1.078,1.81,.61,.031,indigo,bev=.007)
    b(3.79,10.802,1.116,1.01,.328,.052,iron)
    for j in range(4):
        for k in range(13):
            b(3.343+k*.074,10.692+j*.075,1.155,.064,.061,.027,choice(['475064','3c4353','36404d']),bev=.006)
    b(4.58,10.851,1.139,.14,.209,.087,'e4dfcc',bev=.037)
    # Secondary display and pad.
    b(5.236,11,1.098,.697,.431,.048,'b3b8c0')
    with at((5.236,11.232,1.327),(-.15,0,-.12)):
        b(0,0,0,.723,.05,.481,iron)
        b(0,-.033,0,.669,.021,.419,'88c9ea',m='LED')
        for j in range(5):
            b(-.11,-.052,.113-j*.057,.324,.011,.018,'5271a3',bev=0)
    mug(2.468,10.886,1.063,'f8ddaa')
    use('DeskBooks')
    pile(1.274,11.193,1.063,3)
    use('Desk')
    planter(5.968,11.17,1.06,.449,True)
    lamp(2.0,11.39,1.063,.563)
    b(2.679,11.51,1.292,.242,.25,.463,iron)
    for j in range(4): b(2.603+j*.059,11.496,1.597,.044,.043,rand(.31,.52),choice(books),(0,rand(-.26,.26),0))
    use('Sconce')
    b(1.258,11.86,3.488,.264,.156,.28,iron)
    b(1.258,11.51,3.48,.119,.867,.116,iron)
    b(1.258,11.088,3.365,.131,.13,.28,iron)
    cyl(1.258,11.088,3.149,.421,.266,iron,n=8,top=.211)
    cyl(1.258,11.088,3.01,.37,.025,white,n=8,m='Sunbeam')
    light((1.258,11.088,2.94),53,'ffb244',.55,(1.246,11.728,1.43))
    chair()

def chair():
    use('TaskChair')
    with at((3.85,9.98,0),pi-.21):
        cyl(0,0,.352,.081,.51,iron)
        for i in range(5):
            a=i*2*pi/5
            x,y=.446*cos(a),.446*sin(a)
            beam((0,0,.189),(x,y,.149),.068,iron)
            cyl(x,y,.083,.082,.079,'171b29',(pi/2,0,a))
        b(0,0,.598,.797,.734,.136,iron,bev=.047)
        b(0,.334,1.032,.713,.155,.83,'35394b',(-.12,0,0),bev=.052)
        b(0,.446,.987,.145,.118,.73,iron)
        b(0,.436,1.46,.74,.099,.083,iron)
        for side in (-1,1):
            b(.43*side,0,.74,.052,.095,.43,iron)
            b(.43*side,0,.949,.123,.487,.076,'373347')


def lounge():
    use('Reading')
    for x in (6.924,7.658):
        for y in [6.49,9.09]:b(x,y,.138,.128,.126,.28,wood)
    b(7.263,7.79,.306,1.359,3.116,.326,'626587',bev=.054)
    for i in range(3):
        b(7.143,6.934+i*.855,.548,1.129,.848,.218,'b8b5c7',bev=.063)
        b(7.77,6.85+i*.937,.92,.324,.924,1.156,'6c7396',(0,.088,0),bev=.068)
    for y in (6.34,9.216):
        b(7.25,y,.557,1.326,.323,.766,'767797',bev=.057)
    b(7.29,6.797,.934,.312,.529,.53,'edb657',(.226,-.38,.13),bev=.074)
    b(7.28,8.694,.916,.306,.635,.508,cream,(-.15,-.24,.09),bev=.074)
    table(6.96,5.296,0,1.5,1.033,.665,'ae6533')
    use('ReadingLight')
    lamp(7.174,5.273,.666,.704)
    use('Reading')
    pile(6.568,5.404,.67,2)
    mug(6.623,5.005,.674)
    use('ReadingPlant')
    planter(7.35,4.18,0,.793)
    planter(7.224,10.142,0,.824)
    use('Wool')
    b(4.285,7.297,.019,3.597,3.597,.038,cream,bev=.009)
    for i in range(8):
        for j in range(8):
            b(2.746+.44*i,5.757+.44*j,.042,.44,.44,.035,choice(['6f89bd','708ab5','7e97c0']) if (i+j)%2 else choice(['ffeace','fff0d9']),bev=.004)
    for i in range(40):
        for y in [5.465,9.125]: b(2.57+i*.088,y,.019,.047,.143,.031,cream,bev=.006)
    use('Gym')
    with at((2.2,-2.92,0),-.06):
        cyl(.12,0,.147,.147,1.46,'4b76ad',(0,pi/2,0),12)
        for side in [-1,1]:
            cyl(.12+side*.493,0,.147,.153,.073,indigo,(0,pi/2,0),12)
        for side in (-1,1):
            x=side*.39
            cyl(x,.56,.139,.048,.518,iron,(0,pi/2,0))
            for j in [-1,1]:
                cyl(x+j*.185,.56,.139,.138,.122,'28273a',(0,pi/2,0),8)

def build():
    shell()
    bedroom()
    workstation()
    lounge()
    from loft import kitchen, salon, vestibule
    kitchen()
    salon()
    vestibule()
    return residents.build()
