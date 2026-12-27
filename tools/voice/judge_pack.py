"""Joins the takes of the Judge's voice and the court's six sounds into sfx/judgement.mp3 (ADR 0141).

  uv run --with numpy tools/voice/judge_pack.py <folder with the takes> <repo>/sfx/judgement.mp3      (needs ffmpeg)

The takes (ElevenLabs, voice "Seraphfall - The Judge", kept in the project files under judgement-effects/takes):
  n1 n2 n3   "One. Two. ... Ninety-nine.", 33 numbers each
  a1 a2 a3   "And one. And two. ...", the same for the end of a longer number
  hun        "One hundred. ... Nine thousand."
  phr        the 26 phrases in the order of `keys` below; `st` and `en` are the sentence times from its transcript
  choir1/2 horn1/2 gaze1/2   the court's sounds
Result: all MP3s one after the other, then a JSON index { name: [offset, bytes] }, then its length in 4 bytes.
"""
import json, os, subprocess, sys
import numpy as np
target = os.path.abspath(sys.argv[2]); os.chdir(sys.argv[1])
def load(f):return np.frombuffer(subprocess.run(['ffmpeg','-loglevel','error','-i',f,'-ac','1','-ar','44100','-f','f32le','-'],capture_output=True).stdout,'f4')
def segs(f,want):
  a=load(f);h=441;e=np.array([np.sqrt((a[i:i+h]**2).mean()) for i in range(0,len(a),h)]);best=None
  for th in(.004,.006,.008,.012,.016,.003,.002):
    for gap in range(20,120,2):
      on=e>th;S=[];i=0
      while i<len(on):
        if on[i]:
          j=k=i
          while k<len(on) and k-j<gap:
            if on[k]:j=k
            k+=1
          if j-i>8:S.append((i,j+1))
          i=k
        else:i+=1
      if len(S)==want:return a,S,(th,gap)
      if best is None or abs(len(S)-want)<abs(best[0]-want):best=(len(S),th,gap)
  return a,None,best
SR=44100
def cut(a,x,y):
  # level each clip to the same loudness, 6 ms fades
  c=a[max(0,int(x*SR)):int(y*SR)].copy(); f=int(.006*SR); c[:f]*=np.linspace(0,1,f); c[-f*3:]*=np.linspace(1,0,f*3)
  v=c[np.abs(c)>.02]; return c
def level(cs,t=.13):
  a=np.concatenate(cs); g=t/np.sqrt((a[np.abs(a)>.015]**2).mean()); return [np.tanh(c*g*1.0)*.98 if np.abs(c*g).max()>.98 else c*g for c in cs]
P={}
for f,w,names in [('n1',33,[f'n{i}' for i in range(1,34)]),('n2',33,[f'n{i}' for i in range(34,67)]),('n3',33,[f'n{i}' for i in range(67,100)]),('a1',33,[f'a{i}' for i in range(1,34)]),('a2',33,[f'a{i}' for i in range(34,67)]),('a3',33,[f'a{i}' for i in range(67,100)]),('hun',18,[f'n{i*100}' for i in range(1,10)]+[f'n{i*1000}' for i in range(1,10)])]:
  a,S,_=segs(f+'.mp3',w); cs=level([cut(a,x/100-.01,y/100+.05) for x,y in S]); P.update(zip(names,cs))
# phrases: by the transcript's sentence ends, cut at the quietest moment between them
keys='slain chests broken deaths names hours death1 unrepentant asked counted_we walk thief yours nothing paid paid1 back remember learned time see still step light session enter'.split()
st=[0,1.2,2.8,4.16,5.68,7.52,9.12,10.88,12.16,14.08,16.56,18.72,19.6,20.96,22.08,23.76,25.44,28.08,29.44,31.2,32.88,34,36.56,38.64,39.84,41.52]
en=[.8,2.64,3.92,5.56,7.36,8.8,10.76,11.92,13.92,16.44,18.52,19.4,20.84,21.96,23.64,25.28,27.92,29.28,31.08,32.72,33.84,36.48,38.56,39.76,41.44,44.32]
a=load('phr.mp3');h=220;e=np.array([np.sqrt((a[i:i+h]**2).mean()) for i in range(0,len(a),h)]);es=np.convolve(e,np.ones(9)/9,'same')
B=[0.]
for E_,S_ in zip(en,st[1:]):
  x0=E_-.12;x1=S_+.12; lo,hi=int(x0*SR/h),int(x1*SR/h); B.append((lo+int(np.argmin(es[lo:hi])))*h/SR)
B.append(len(a)/SR)
cs=[]
for x,y in zip(B,B[1:]):
  lo,hi=int(x*SR/h),int(y*SR/h); on=np.where(e[lo:hi]>.005)[0]; cs.append(cut(a,(lo+on[0])*h/SR-.012,(lo+on[-1])*h/SR+.05))
P.update(zip(keys,level(cs))); print({k:round(len(P[k])/SR,2) for k in keys})
os.makedirs('out',exist_ok=True)
def enc(src,name,br,af=None,ch=1):
  subprocess.run(['ffmpeg','-loglevel','error','-y',*src,'-ac',str(ch),*(['-af',af] if af else []),'-ar','44100','-b:a',br,'-map_metadata','-1','-id3v2_version','0',f'out/{name}.mp3'],check=True,input=None)
for k,c in P.items():
  open('t.raw','wb').write(c.astype('f4').tobytes()); enc(['-f','f32le','-ar','44100','-ac','1','-i','t.raw'],k,'64k')
for k in('choir1','choir2','horn1','horn2','gaze1','gaze2'):
  enc(['-i',k+'.mp3'],k,'80k',('volume=8dB,' if 'gaze' in k else '')+'silenceremove=start_periods=1:start_threshold=-60dB,alimiter=limit=0.9')
idx={};data=b''
for k in list(P)+['choir1','choir2','horn1','horn2','gaze1','gaze2']:
  b=open(f'out/{k}.mp3','rb').read(); idx[k]=[len(data),len(b)]; data+=b
j=json.dumps(idx,separators=(',',':')).encode()
open(target,'wb').write(data+j+len(j).to_bytes(4,'little')); print(len(idx),len(data)+len(j)+4)
