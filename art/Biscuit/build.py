"""Build Biscuit in Blender. All design points use X right, Y up, Z towards the cook."""
import bpy, bmesh, math, pathlib
from math import sin, cos, pi, exp, sqrt
from mathutils import Vector
from collections import defaultdict

root = pathlib.Path(__file__).resolve().parents[2]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
rig = bpy.data.armatures.new('Pocket pastry chef')
arm = bpy.data.objects.new('Biscuit',rig)
scene.collection.objects.link(arm)
bpy.context.view_layer.objects.active = arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
def P(p):
    return Vector((p[0],-p[2],p[1]))
def joint(name, parent, at, end=None):
    b = rig.edit_bones.new(name)
    b.head = P(at)
    b.tail = P(end) if end else b.head + Vector((0,0,.16))
    if parent:
        b.parent = rig.edit_bones[parent]
    return name

joint('Root', None, (0,0,0))
# Three joints between the hips and the chest let the back arch, stretch and
# curve sideways. Cats bend most just ahead of the hips.
joint('Hip','Root',(0,.57,-.60),(0,.599,-.42))
joint('Loin','Hip',(0,.599,-.42),(0,.6295,-.23))
joint('Back','Loin',(0,.6295,-.23),(0,.66,-.04))
joint('Chest','Back',(0,.66,-.04),(0,.92,.38))
joint('Head','Chest',(0,1.06,.40),(0,2.2,.47))
joint('Hat','Head',(0,2.29,.39),(-.16,3.1,.35))
joint('Jaw','Head',(0,1.54,1.26))
for s,k in [(-1,'L'),(1,'R')]:
    joint('Ear'+k,'Head',(s*.68,2.03,.43),(s*.98,2.54,.41))
    joint('Eye'+k,'Head',(s*.391,1.704,1.204))
    joint('Lid'+k,'Head',(s*.391,1.704,1.204))
    joint('Shoulder'+k,'Chest',(s*.32,.84,.42),(s*.34,.50,.32))
    joint('Elbow'+k,'Shoulder'+k,(s*.34,.50,.32),(s*.346,.225,.52))
    joint('Paw'+k,'Elbow'+k,(s*.346,.225,.52),(s*.346,.15,.76))
    joint('Thigh'+k,'Hip',(s*.38,.72,-.66),(s*.4,.39,-.52))
    joint('Hock'+k,'Thigh'+k,(s*.4,.39,-.52),(s*.405,.19,-.77))
    joint('Foot'+k,'Hock'+k,(s*.405,.19,-.77),(s*.405,.14,-.52))

tail = [(0,.52,-.91),(.43,.49,-1.24),(.98,.49,-1.25),(1.31,.73,-1.17),
        (1.39,1.11,-1.05),(1.25,1.42,-.90),(1.22,1.56,-.70)]
for i in range(len(tail)-1):
    joint('Tail'+str(i),'Tail'+str(i-1) if i else 'Hip',tail[i],tail[i+1])
bpy.ops.object.mode_set(mode='OBJECT')
rig.display_type='STICK'
arm.show_in_front=True

def col(c):
    if type(c)!=str: return c
    return tuple((int(c[i:i+2],16)/255)**2.2 for i in (0,2,4))
def mix(a,b,f):
    f = max(0,min(1,f))
    return tuple(u*(1-f)+v*f for u,v in zip(col(a),col(b)))
def weights(a,b,f):
    f = max(0,min(1,f))
    return {a:1-f,b:f} if a!=b else {a:1}

# The jacket and the furry hindquarters share one spread of weights along the
# spine, so they stay together however far the back bends.
def spine(x,y,z):
    stops = [(-.66,'Hip'),(-.36,'Loin'),(-.13,'Back'),(.12,'Chest')]
    for (a,low),(b,high) in zip(stops,stops[1:]):
        if z<b:
            return weights(low,high,(z-a)/(b-a))
    return {'Chest':1}

bags = defaultdict(lambda:[[],[],[],[]])
def surface(mat,bone,color,fn,N,M):
    pts,faces,colors,groups=bags[mat]
    start = len(pts)
    for j in range(M+1):
        v=j/M
        for i in range(N):
            u=i*2*pi/N
            p = fn(u,v)
            pts.append(P(p))
            colors.append((*col(color(*p) if callable(color) else color),1.0))
            w=bone(*p) if callable(bone) else bone
            groups.append({w:1} if type(w)==str else w)
            if j:
                a=start+(j-1)*N+i
                b=start+(j-1)*N+(i+1)%N
                faces.append((a,b,b+N,a+N))
def ball(mat,bone,color,c,r,n=18,m=12,turn=0,lean=0,form=None):
    def fn(u,v):
        t=pi*(v-.5)
        x,y,z=sin(u)*cos(t),sin(t),cos(u)*cos(t)
        if form: x,y,z=form(x,y,z)
        x*=r[0]
        y*=r[1]
        z*=r[2]
        yy=y*cos(turn)+x*sin(turn)
        return (c[0]+x*cos(turn)-y*sin(turn),c[1]+yy*cos(lean)-z*sin(lean),c[2]+yy*sin(lean)+z*cos(lean))
    surface(mat,bone,color,fn,n,m)
def line(mat,bone,color,points,radius,N=8,M=12):
    points=list(map(Vector,points))
    def path(t):
        v=min(.999999,max(0,t))*(len(points)-1)
        i=int(v)
        a,b,c,d=[points[min(len(points)-1,max(0,k))] for k in range(i-1,i+3)]
        v-=i
        return b+.5*v*((c-a)+v*((2*a-5*b+4*c-d)+v*(3*b-3*c+d-a)))
    prev=Vector((1,0,0))
    frames=[]
    for j in range(M+1):
        t=j/M
        tangent=(path(t+.001)-path(t-.001)).normalized()
        if abs(prev.dot(tangent))>.999: prev=Vector((0,1,0))
        z=prev.cross(tangent).normalized()
        x=tangent.cross(z)
        frames.append((x,z,path(t)))
        prev=x
    def fn(u,t):
        x,z,p=frames[round(t*M)]
        r=radius(t) if callable(radius) else radius*min(1,.16+sin(t*pi)*M*.36)
        return p+r*(x*sin(u)+z*cos(u))
    surface(mat,bone,color,fn,N,M)

cream='ffe1b7'
milk='fff3da'
ginger='f0a164'
cocoa='54221c'
red='e02220'
def headcolor(x,y,z):
    # toasted crown, vanilla muzzle, russet tabby marks, pink cheeks
    a=abs(x)
    c=mix('fff0d4','ffc184',.22+(y-1.63)*.84)
    c=mix(c,'fff2d7',exp(-((y-1.43)/.27)**2-(x/.42)**4))
    if z>.5:
        for h in [1.68,1.84]:
            c=mix(c,ginger,.88*exp(-((a-.97)/.19)**4-((y-h-.35*(a-.97))/.053)**2))
        for i in range(3):
            c=mix(c,ginger,.78*exp(-((x-(i-1)*(.25+(y-2.1)*.22))/.076)**2-((y-2.38+abs(i-1)*.08)/.22)**4))
        c=mix(c,'ff8271',.88*exp(-((a-.598)/.19)**2-((y-1.50)/.101)**2))
    return c
# Seat the eyes in shallow sockets. Project lids, irises and highlights onto
# the same curved surface, including on the far side of a running head.
def socket(x,y):
    return .021*exp(-(((abs(x)-.391)/.201)**2+((y-1.704)/.204)**2)**2)
def cheek(x,y):
    v=(y-1.715)/.79
    u=x/(1.045*(1-.182*v))
    return .466+.858*(1-.09*v)*sqrt(max(0,1-u*u-v*v))-socket(x,y)
def headform(x,y,z):
    X=x*(1-.182*y)
    inset=socket(1.045*X,1.715+y*.79) if z>0 else 0
    return X,y,z*(1-.09*y)-inset/.858
ball('Coat','Head',headcolor,(0,1.715,.466),(1.045,.79,.858),128,64,form=headform)
for s,k in [(-1,'L'),(1,'R')]:
    e='Ear'+k
    def ear(x,y,z): return (x*(1-.59*y),y,z*(1-.44*y))
    ball('Coat',e,cream,(s*.811,2.177,.445),(.335,.492,.21),32,22,turn=-s*.52,form=ear)
    ball('Felt',e,lambda x,y,z:mix('ffac87','e76e56',(2.47-y)*2),(s*.854,2.221,.552),(.233,.352,.125),24,16,turn=-s*.52,form=ear)
    for i in range(3):
        ball('Coat',e,cream,(s*(.904+i*.04),2.07-i*.037,.67),(.038,.122-i*.017,.028),10,8,turn=-s*(.26+i*.37))
    x=s*.391
    y=1.704
    eye='Eye'+k
    lid='Lid'+k
    def inlay(material,paint,dx,dy,rx,ry,h,n):
        def cap(u,v):
            t=pi*(v-.5)
            X=x+dx+sin(u)*cos(t)*rx
            Y=y+dy+sin(t)*ry
            curve=max(0,1-((X-x)/.177)**2-((Y-y)/.181)**2)
            Z=cheek(X,Y)+.006+.033*curve+h+.0035*cos(u)*cos(t)
            return (X,Y,Z)
        surface(material,eye,paint,cap,n,n//2)
    inlay('Glaze','47221c',0,0,.177,.181,0,44)
    inlay('Glaze',lambda x,y,z:mix('a95521','301719',(y-1.55)*5),0,-.008,.153,.155,.006,38)
    inlay('Glaze','271417',0,.009,.125,.129,.012,38)
    inlay('Sugar','fffaf4',-.046,.065,.039,.042,.020,20)
    inlay('Sugar','ffefcf',.064,-.064,.018,.018,.020,14)
    line('Felt',lid,cocoa,[(x+s*d,y+h,cheek(x+s*d,y+h)+.015) for d,h in [(-.141,-.041),(-.072,.036),(.012,.058),(.09,.036),(.157,-.017)]],.029)
    for i in range(2):
        line('Felt','Head','984332',[(s*a,b,cheek(a,b)+.021) for a,b in [(.632,1.53-.077*i),(.755,1.553-.13*i),(.888,1.569-.174*i)]],lambda t:.019*(sin(t*pi)**.45))
        line('Linen','Head','ffedce',[(s*.67,1.52-i*.088,1.163),(s*.94,1.58-i*.157,1.12),(s*1.23,1.585-i*.22,1.05),(s*(1.40-i*.087),1.525-i*.272,.90)],lambda t:.006*(1-t**1.4),6,16)
    for i in range(3):
        ball('Felt','Head','ffb49c',(s*(.55+i*.048),1.50,1.217-i*.028),(.012,.028,.015),10,8,turn=-.51)
    line('Felt','Head','bb6941',[(s*.312,1.974,1.225),(s*.39,1.997,1.19),(s*.483,1.976,1.166)],lambda t:.021*sin(pi*t)**.5)
    line('Felt','Head',cocoa,[(0,1.588,1.347),(s*.046,1.542,1.344),(s*.10,1.54,1.335),(s*.144,1.583,1.326)],.019)
ball('Felt','Head','c44935',(0,1.611,1.351),(.063,.045,.036),20,12,form=lambda x,y,z:(x*(1+.49*y),y,z))
ball('Sugar','Head','ffd6bd',(-.018,1.631,1.38),(.014,.007,.008),10,8)
ball('Felt','Jaw','672021',(0,1.464,1.313),(.106,.125,.029),22,16)
ball('Felt','Jaw','ff7e7a',(0,1.419,1.338),(.078,.069,.014),18,12)

# Puffy chef's toque, tilted slightly towards one ear
def hat(x,y,z):
    return (x*.979-y*.203,2.325+x*.203+y*.979,z+.451)
for i in range(8):
    t=pi*i/4
    ball('Linen','Hat','fff9ea',hat(sin(t)*.44,.431+.06*cos(3*t),cos(t)*.437),(.325,.33+.045*cos(3*t),.33),24,16,turn=.205)
ball('Linen','Hat','fff9ea',hat(0,.55,0),(.481,.351,.49),28,18,turn=.205)
ball('Linen','Hat','fff0d9',hat(0,.108,0),(.692,.181,.67),44,16,turn=.205,
    form=lambda x,y,z:(x*(1+y*y*.61),y,z*(1+y*y*.61)))
# Soft jacket, rounded hindquarters, and paws
ball('Linen',spine,'fff2da',(0,.62,-.17),(.565,.521,.885),28,22)
ball('Coat',spine,cream,(0,.574,-.699),(.565,.508,.571),22,16)
for s,k in [(-1,'L'),(1,'R')]:
    for front,A,B,C in [(True,'Shoulder','Elbow','Paw'),(False,'Thigh','Hock','Foot')]:
        x=s*(.346 if front else .405)
        z=.56 if front else -.718
        ball('Linen' if front else 'Coat',A+k,'fff6dc' if front else cream,
             (x,.62,z-.207 if front else z+.03),(.241,.337,.273 if front else .35),20,14,lean=-.19)
        ball('Coat',lambda x,y,z:weights(A+k,B+k,(.58-y)*4.7),cream,(x,.36,z-.13 if front else z+.073),(.183,.308,.206),20,12,lean=-.61 if front else .62)
        ball('Coat',C+k,milk,(x,.156,z+.044),(.225,.16,.243),22,14)
        for i in [-1,0,1]:
            ball('Coat',C+k,milk,(x+i*.107,.125,z+.181-.024*abs(i)),(.093,.102,.112),14,10)
            ball('Felt',C+k,'f58b7c',(x+i*.104,.024,z+.213-abs(i)*.028),(.047,.025,.052),12,8)
        ball('Felt',C+k,'f58b7c',(x,.012,z+.049),(.115,.028,.09),14,8)
# A curled, striped plume with weights flowing continuously across six joints
def tailweights(x,y,z):
    p=Vector((x,y,z))
    d,i,t=min((((p-Vector(a))-v*f).length,j,f)
        for j,(a,b) in enumerate(zip(tail,tail[1:]))
        for v in [Vector(b)-Vector(a)] for f in [min(1,max(0,(p-Vector(a)).dot(v)/v.length_squared))])
    k=max(0,i+t-.45)
    return weights('Tail'+str(int(k)),'Tail'+str(min(5,int(k)+1)),k-int(k))
def stripes(x,y,z):
    return mix(mix('ffca90','f2a15c',.43+.5*sin(x*6+19*y)),milk,(y-1.237)*5)
line('Coat',tailweights,stripes,tail,lambda t:(.132+.091*sin(t*pi*.84))*min(1,sqrt(9*(1-t))),22,56)
# Gingham neckerchief
def ring(u,t):
    a=2*pi*t
    return (.58*sin(u)+.101*cos(a)*sin(u),.951+.119*sin(a)-.133*cos(u)+.038*sin(u),.306+(.583+.104*cos(a))*cos(u))
surface('Gingham','Chest',red,ring,72,16)
ball('Gingham','Chest',red,(-.18,.781,.927),(.128,.114,.095),18,12)
for i in [-1,1]:
    ball('Gingham','Chest',red,(-.18+i*.162,.672,.91-.041*(1-i)),(.093,.237,.07),16,12,turn=.974*i)
for y in [.55,.392]:
    ball('Glaze','Chest','d28242',(0,y,.726),(.041,.041,.031),12,8)

for name,(verts,faces,colors,groups) in bags.items():
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(verts,[],faces)
    bm=bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    for p in mesh.polygons:
        p.use_smooth=True
    attr=mesh.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT')
    for i,c in enumerate(colors):
        attr.data[i].color=c
    mat=bpy.data.materials.new(name)
    mat.use_nodes=True
    nt=mat.node_tree
    bs=nt.nodes.get('Principled BSDF')
    bs.inputs['Roughness'].default_value=.24 if name=='Glaze' else .84
    paint=nt.nodes.new('ShaderNodeVertexColor')
    paint.layer_name='Color'
    paint.location=(-435,265)
    nt.links.new(paint.outputs['Color'],bs.inputs['Base Color'])
    mesh.materials.append(mat)
    obj=bpy.data.objects.new(name,mesh)
    scene.collection.objects.link(obj)
    obj.parent=arm
    for i,w in enumerate(groups):
        for k,amount in w.items():
            if amount>0:
                vg=obj.vertex_groups.get(k) or obj.vertex_groups.new(name=k)
                vg.add([i],amount,'REPLACE')
    skin=obj.modifiers.new('Biscuit rig','ARMATURE')
    skin.object=arm
# The browser drives the rig. Leave a friendly rest pose in the source scene.
bpy.ops.export_scene.gltf(filepath=str(root/'web/biscuit/Biscuit.glb'),export_format='GLB',
    export_animations=False,export_texcoords=False,export_vertex_color='ACTIVE',export_yup=True)
for k in ('L','R'):
    arm.pose.bones['Lid'+k].scale=(.001,)*3
arm.show_in_front=False
for area in bpy.context.screen.areas:
    if area.type=='VIEW_3D':
        sp=area.spaces.active
        sp.shading.color_type='VERTEX'
        sp.shading.light='STUDIO'
        sp.overlay.show_overlays=False
        sp.region_3d.view_distance=5.25
        sp.region_3d.view_location=(0,0,1.55)
        sp.region_3d.view_rotation=(.707107,.707107,0,0)
        sp.region_3d.view_perspective='ORTHO'
bpy.ops.wm.save_as_mainfile(filepath=str(root/'art/Biscuit/Biscuit.blend'),compress=True)
