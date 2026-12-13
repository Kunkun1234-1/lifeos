"""The south entrance, exercise room, open kitchen and second sitting area."""
from studio import *

teal, slate, milk, marble = '527d78','385564','f4e3c0','ead5b7'

def panorama(x,y,w,base,h,angle=0):
    """Layered alpine landscape, in front of a window on the north wall."""
    with at((x,y,base),angle):
        b(0,.21,h/2,w+.1,.04,h+.1,'7ab6ef',m='Vista')
        for dx,dz in [(-.29,.8),(.18,.72),(.34,.87)]:
            b(dx*w,.17,dz*h,.87,.045,.14,'ffeede',m='Vista')
            b(dx*w-.08,.17,dz*h+.1,.37,.045,.14,'fff5dc',m='Vista')
        for row,c in enumerate([['7296bb','83b0d5'],['4e8378','669697'],['7ea443','99b948']]):
            for i in range(22):
                a=(i+.5)/22
                height=h*(.4+.105*sin(12*a+row*4)+rand(.01,.18)-.155*row)
                b((a-.5)*w,.119-row*.057,height/2,w/22+.01,.054,height,choice(c),m='Vista')
        n=round(w/1.34)
        for i in range(n+1):
            b(w*(i/n-.5),-.046,h/2,.11,.15,h+.1,iron)
        for z in [0,h*.72,h]:
            b(0,-.071,z,w+.08,.145,.092,iron)
        b(0,-.125,-.028,w+.2,.41,.137,honey)

def kitchen():
    use('Kitchen')
    for x,w in [(9.265,2.27),(15.31,1.58)]:
        b(x,12.115,2.21,w,.28,4.42,'e1c5b3')
    b(12.45,12.12,.671,4.13,.28,1.342,'e1c5b3')
    b(12.45,12.12,4.08,4.13,.28,.77,'e1c5b3')
    b(12.15,11.986,4.337,7.96,.4,.26,'e9d0be')
    use('LandscapeBay')
    panorama(12.46,12,4.12,1.32,2.4)
    use('Kitchen')
    # Tall cold storage with handles, magnets and notes.
    b(9.34,11.3,1.54,1.41,1.32,3.08,slate,bev=.054)
    for z,h in [(.52,.89),(2,2)]:
        b(9.34,10.606,z,1.4,.16,h,teal,bev=.052)
        b(8.86,10.494,z,.065,.084,h*.55,brass,m='Copper')
    for x,z,c,r in [(9.46,2.4,milk,-.13),(9.68,2.06,'ffba4e',.08)]:
        b(x,10.517,z,.31,.021,.382,c,(0,r,0))
        b(x,10.49,z+.14,.071,.061,.071,'cd5649')
    planter(9.33,11.3,3.1,.72)
    b(12.99,11.398,.54,5.76,1.06,1.08,wood)
    for i in range(6):
        x=10.59+i*.96
        b(x,10.831,.569,.942,.084,1.02,teal if i!=4 else iron)
        b(x,10.74,.897,.335,.095,.048,brass)
        if i==4:
            b(x,10.778,.481,.743,.039,.524,'152338')
            for k in range(3):cyl(x-.22+k*.22,10.75,1.01,.044,.07,milk,(pi/2,0,0))
    b(12.993,11.34,1.142,5.84,1.23,.146,marble,bev=.035)
    b(12.24,11.36,1.23,1.05,.64,.055,'90a6ad')
    b(12.24,11.36,1.259,.93,.53,.027,slate)
    b(12.24,11.77,1.48,.069,.065,.54,iron)
    b(12.24,11.583,1.744,.069,.426,.069,iron)
    b(12.24,11.37,1.67,.069,.065,.194,iron)
    b(14.49,11.33,1.23,1.27,.78,.06,iron)
    for i in [-1,1]:
        cyl(14.49+i*.3,11.34,1.266,.24,.022,'8995a2')
    cyl(14.79,11.34,1.47,.249,.39,'bb5637')
    cyl(14.79,11.34,1.672,.264,.044,cream)
    b(14.79,11.34,1.736,.144,.085,.085,wood)
    for dx in [-.3,.3]:b(14.79+dx,11.34,1.56,.169,.11,.084,iron)
    for i in range(2):
        x=14.97+.68*i
        b(x,11.66,2.94,.66,.61,1.74,honey)
        b(x-.18,11.31,2.36,.048,.079,.295,brass)
    planter(10.59,11.33,1.22,.69)
    for i in range(3):
        cyl(13.15+i*.21,11.72,1.345,.09,.263,choice(books))
        cyl(13.15+i*.21,11.72,1.493,.097,.047,oak)
    use('KitchenBar')
    # Breakfast island. Wood fluting, terrazzo counter, saddle stools.
    b(12.45,8.65,.55,4.18,1.25,1.1,wood)
    for i in range(32):
        b(10.45+i*.129,7.998,.588,.107,.091,1.01,oak if i%2 else 'b57543')
    b(12.45,8.523,1.175,4.56,1.758,.156,marble,bev=.045)
    for x in [10.98,12.45,13.92]:
        for sx in [-1,1]:
            for sy in [-1,1]:
                beam((x+.28*sx,7.073+.27*sy,.044),(x+.198*sx,7.073+.19*sy,.762),.076,wood)
        b(x,7.07,.795,.742,.686,.14,teal,bev=.059)
        b(x,6.79,1.006,.716,.122,.439,teal,(.13,0,0),bev=.041)
        b(x,6.825,.304,.51,.069,.064,honey)
        cyl(x,8.03,1.279,.28,.05,milk,n=16)
        cyl(x,8.03,1.307,.22,.023,'dbae77',n=16)
        mug(x+.43,8.15,1.255,slate)
        use('KitchenTrack')
        # Suspended copper-rimmed lamps on a shared track.
        cyl(x,8.58,3.76,.022,1.21,iron)
        cyl(x,8.58,3.205,.104,.244,brass,m='Copper')
        cyl(x,8.58,3,.386,.341,slate,n=8,top=.165)
        cyl(x,8.58,2.828,.393,.059,brass,n=8)
        cyl(x,8.58,2.79,.33,.026,white,n=8,m='Sunbeam')
        light((x,8.58,2.7),48,'ffc265',.51,(x,8.58,1.25))
        use('KitchenBar')
    use('KitchenTrack')
    b(12.45,8.58,4.337,4.17,.184,.131,wood)
    for x in [10.46,14.44]:b(x,10.23,4.337,.178,3.43,.131,wood)
    use('KitchenBar')
    planter(10.68,8.86,1.26,.532)
    cyl(12.45,8.82,1.35,.285,.19,cream,top=.459)
    for i in range(7):
        a=i*2*pi/7
        b(12.45+.274*sin(a),8.82+.231*cos(a),1.512,.188,.178,.171,choice(['ff9c21','da4b38','acce54']),a,bev=.044)
    b(12.45,8.82,1.631,.21,.23,.216,'e9bd39',bev=.055)

def salon():
    use('Carpet')
    b(12.52,2.36,.024,5.52,5.52,.048,'647d91')
    b(12.52,2.36,.054,5.28,5.28,.027,'f6dfb9')
    b(12.52,2.36,.068,5.11,5.11,.019,'79959d',bev=.003)
    for i in range(11):
        for j in range(11):
            if (i+j)%2:continue
            a=max(abs(i-5),abs(j-5))
            b(10.27+i*.45,.11+j*.45,.078,.27,.27,.009,
              ['fff0c8','f1bb69','f3dbae','49667c','8ba9ad','90aeb4'][a],pi/4,bev=.002)
    use('Salon')
    # Modular chaise and a striped throw.
    for i in range(4):
        y=.744+i*1.179
        x=14.43 if i else 13.804
        width=1.68 if i else 2.94
        b(x,y,.302,width,1.183,.397,pecan,bev=.05)
        b(x-.085,y,.61,width-.05,1.169,.446,'f3d5ae',bev=.09)
        b(15.06,y,1,.438,1.177,1.338,'d7ad8a',(0,.13,0),bev=.094)
        b(14.718,y,1.194,.343,1.125,.998,'ffe1ba',(0,.21,0),bev=.095)
    for y in [.071,4.98]:b(14.42,y,.723,1.782,.369,1.152,'d7ae8d',bev=.063)
    for y,c in [(.492,'39716c'),(1.24,'efa53c'),(3.974,slate),(4.468,'e6a355')]:
        b(14.25,y,1.17,.39,.673,.68,c,(rand(-.4,.4),.341,.052),bev=.094)
    for i in range(7):
        x=12.6+i*.142
        c=teal if i not in (1,5) else 'accfbf'
        b(x,.769,.856,.146,1.276,.054,c)
        b(x,.127,.569,.147,.049,.565,c)
    table(12.14,2.97,.09,1.42,2.148,.578,honey)
    b(12.14,2.97,.68,1.46,2.182,.081,'d79352')
    pile(12.134,2.37,.72,3)
    mug(12.534,2.846,.72)
    planter(11.91,3.563,.72,.656)
    planter(15.08,5.778,0,1.06,True)
    table(14.52,-.774,0,1.106,1.001,.702)
    lamp(14.52,-.774,.704,.89)
    # Turntable, stereo speakers and mountain print in a low freestanding frame.
    use('Media')
    with at((9.462,2.56,0),pi/2):
        b(0,0,.436,4.316,.838,.659,wood)
        b(0,0,.784,4.381,.904,.132,honey)
        for x in [-1.57,-.52,.52,1.57]:
            b(x,-.438,.439,1.01,.081,.52,oak)
            b(x,-.498,.542,.287,.064,.049,brass)
            for i in [-.3,.3]:b(x+i,0,.092,.1,.6,.185,wood)
        b(0,0,1,.897,.416,.071,iron)
        b(0,0,1.152,.289,.18,.527,iron)
        b(0,.022,1.958,2.856,.138,1.638,iron)
        landscape_print(0,-.071,1.958,2.643,1.436)
        for x in [-1.824,1.824]:
            b(x,0,1.239,.441,.48,.772,iron)
            for z,r in [(1.117,.143),(1.418,.081)]:
                cyl(x,-.254,z,r,.044,brass,(pi/2,0,0))
                cyl(x,-.285,z,r*.7,.046,slate,(pi/2,0,0))
        # Acoustic slats facing the central gallery.
        for i in range(23):
            b((i-11)*.119,.132,1.93,.098,.066,1.53,pecan if i%2 else oak)
    planter(9.515,-.153,0,.816,True)

def vestibule():
    use('Fitness')
    b(2.672,-1.118,.035,3.08,1.517,.067,'40618c',bev=.025)
    for x in [1.36,3.98]:b(x,-1.118,.073,.124,1.493,.011,'819ec4',bev=.002)
    use('FitnessRack')
    with at((.524,-1.63,0),pi/2):
        for x in [-.87,.87]:
            b(x,0,.796,.105,.116,1.591,iron)
            b(x,0,.073,.194,.754,.146,iron)
        for i in range(3):
            h=.333+i*.48
            b(0,0,h,1.978,.46,.098,slate)
            for x in [-.57,0,.57]:
                cyl(x,0,h+.21,.047,.426,'9c9ca8',(0,pi/2,0))
                for j in [-1,1]:
                    cyl(x+j*.168,0,h+.21,.137,.113,'282935',(0,pi/2,0),8)
                    cyl(x+j*.232,0,h+.21,.066,.026,brass,(0,pi/2,0),8)
        for i in [-1,0,1]:landscape_print(i*.85,.401,2.734,.727,1.48)
    planter(.634,-3.18,0,.764,True)
    use('Hall')
    table(10.15,-3.38,0,3.94,.857,1.03,pecan)
    b(10.15,-3.38,.723,3.75,.747,.485,honey)
    for x in [8.92,10.15,11.38]:
        b(x,-2.986,.733,1.183,.065,.412,oak)
        b(x,-2.923,.794,.17,.076,.05,brass)
    pile(10.91,-3.423,1.03,4)
    planter(11.763,-3.42,1.03,.62)
    lamp(8.711,-3.42,1.03,.74)
    planter(7.62,-3.42,0,.69)
    planter(15.08,-3,0,1.16,True)
    use('Welcome')
    b(6,-3.229,.025,2.129,1.453,.043,teal)
    for x in [5.076,6.924]:b(x,-3.236,.047,.078,1.437,.01,milk,bev=0)
    for i in range(3):
        for s in [-1,1]:
            b(6+s*.143,-3.486+i*.246,.051,.328,.084,.012,milk,-s*.49,bev=.002)
    # Two cutaway walls appear when the camera comes inside.
    use('East')
    for y in [-3.28,4,11.28]:
        b(16.131,y,2.21,.28,1.44,4.42,'e4c6ae')
    for y in [.36,7.64]:
        b(16.131,y,.285,.28,5.84,.57,'e4c6ae')
        b(16.131,y,4.172,.28,5.84,.486,'e4c6ae')
        panorama(16,y,5.84,.57,3.362,-pi/2)
    b(15.943,4,.113,.12,16,.226,wood)
    b(16,4,4.337,.363,16,.253,cream)
    use('South')
    b(8,-4.146,2.21,16.29,.288,4.42,'ebc5a7')
    b(8,-4,4.337,16.28,.383,.25,cream)
    for x,w in [(2.5,5),(11.5,9)]: b(x,-3.949,.117,w,.123,.234,wood)
    with at((6,-4,0),pi):
        b(0,-.055,1.476,1.97,.186,2.952,wood)
        b(0,-.155,1.394,1.588,.026,2.754,white,m='Window')
        b(0,-.123,2.928,2.269,.273,.184,honey)
        for x in [-1.296,1.296]:
            b(x,-.162,2.44,.23,.262,.377,white,m='Lantern')
            for z in [2.199,2.681]:b(x,-.157,z,.338,.348,.091,iron)
        for i,side in enumerate(['Left','Right']):
            use('SouthDoor'+side)
            for j in range(3):
                x=(3*i+j-2.5)*.268
                b(x,-.207,1.393,.265,.091,2.776,oak)
            b((i-.5)*.328,-.302,1.301,.072,.134,.482,brass)
        use('South')
        for x in [-4.37,-3.29,-5.45,2.7,3.78]:
            landscape_print(x,-.1,2.449,.913,1.43)
        for x in [-7.88,-7.02]:board(x,-.07,2.027,.45)
    # Visible in the walk-through; hidden in the cutaway and shadow pass.
    use('Ceiling')
    b(8,4,4.554,16.28,16.34,.215,'f3e0c9')
    for x in [.27,4.3,8.25,12.3,15.75]:
        b(x,4,4.38,.22,16.18,.14,'bd8b64')
    for y in [-3.77,4.12,11.67]:
        b(8,y,4.37,16,.215,.16,'c99568')
    for x in [2.1,6.3,10.3,14.4]:
        for y in [-1.49,1.92,6.37,9.74]:
            b(x,y,4.427,.311,.314,.053,'a47a58')
            b(x,y,4.393,.212,.218,.032,white,m='Window')
