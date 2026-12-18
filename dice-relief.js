import {MeshStandardMaterial, SphereGeometry, Vector3} from 'three';
import {FACE_NORMALS} from './dice-model.js';

// Dot instances use a unit disc in XZ, with local Y scaled by .016.
// Their centres are .002 below the surface, so the lip sits at .125.
function cap(raised) {
  const geometry = new SphereGeometry(1, 24, 8, 0, Math.PI*2, 0, Math.PI/2);
  const {position,normal} = geometry.attributes;
  const height = raised ? 3.35 : -2.95;
  const radius = raised ? 1 : 1.015;
  const n = new Vector3();
  for (let i=0;i<position.count;i++) {
    const x=position.getX(i), z=position.getZ(i);
    position.setXYZ(i, radius*x, .125+height*(1-x*x-z*z), radius*z);
    n.set(2*height*x/radius,1,2*height*z/radius).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  return geometry;
}

const raisedLight = `
  vec3 N = normalize(axis + radial*1.12);
  float shine = pow(max(dot(N,normalize(L+normalize(cameraPosition))),0.),32.);
  float fall = smoothstep(-.8,.78,dot(radial,L)-.26*radial.z);
  outgoingLight *= mix(.48,1.,upper)*(.43+.57*fall);
  outgoingLight += upper*shine*vec3(.64,.68,.74)+vColor.rgb*(1.-upper)*.12;
`;

const recessedLight = `
  // Project a ray up to the opening. The lip shades points outside it.
  float elevation = dot(axis,L);
  vec3 hit = radial+(L-axis*elevation)*(.54*max(0.,1.-dot(radial,radial))/max(.03,elevation));
  float shade = smoothstep(.63,1.04,length(hit));
  float white = smoothstep(.45,.95,vColor.r);
  float incidence = dot(radial,L);
  outgoingLight *= mix(.56,1.,upper)*(1.-shade*.80);
  outgoingLight *= mix(1.,.64+.29*smoothstep(-.35,.4,-incidence),white*upper);
  outgoingLight += vColor.rgb*(.025*upper+(.22-.18*incidence)*(1.-upper));
`;

function enamel(raised,keyDir) {
  const material = new MeshStandardMaterial({roughness:raised ? .30 : .32});
  material.customProgramCacheKey = () => raised ? 'raised' : 'recessed';
  material.onBeforeCompile = shader => {
    shader.uniforms.keyDir=keyDir;
    const vary='varying vec3 radial; varying vec3 axis;\n';
    shader.vertexShader=vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      mat3 basis = mat3(modelMatrix)*mat3(instanceMatrix);
      radial = basis*vec3(position.x,0.,position.z)/length(basis[0]);
      axis = normalize(basis[1]);
      ${raised ? 'transformed.y=.125+(transformed.y-.125)*mix(.38,1.,smoothstep(.4,.95,axis.y));' : ''}
    `);
    shader.fragmentShader=vary+'uniform vec3 keyDir;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float upper = smoothstep(.4,.95,axis.y);
      vec3 L = normalize(keyDir);
      ${raised ? raisedLight : recessedLight}
      #include <opaque_fragment>
    `);
  };
  return material;
}

// Share the actual face layout with the mesh. Only test dots on the visible
// plane, in die coordinates so the cutouts follow each die through its roll.
export function createRelief(piece,sun,resources) {
  const keyDir={value:sun.position};
  const styles={classic:{geometry:piece.dots.geometry,material:piece.dots.material}};
  const centers=piece.transforms.map((matrix,i)=>{
    const normal=new Vector3(...FACE_NORMALS[piece.dotFaces[i]]);
    return new Vector3().setFromMatrixPosition(matrix).addScaledVector(normal,.002);
  });
  const surface = shader => {
    shader.uniforms.keyDir=keyDir;
    shader.uniforms.centers={value:centers};
    shader.uniforms.recessed=recessed;
    const vary='varying vec3 lampLocal; varying vec3 localPt; varying float upper;\n';
    shader.vertexShader='uniform vec3 keyDir;'+vary+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      localPt=position;
      lampLocal=normalize(keyDir*mat3(modelMatrix));
      vec3 up=normalize(vec3(modelMatrix[0].y,modelMatrix[1].y,modelMatrix[2].y));
      upper=step(max(abs(up.x),max(abs(up.y),abs(up.z)))-.00001,dot(up,normal));
    `);
    shader.fragmentShader=vary+'uniform vec3 centers[21]; uniform bool recessed;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
      float size = mix(.094,.114,upper);
      float shadow = 0.;
      for(int i=0;i<21;i++){
        vec3 delta=localPt-centers[i];
        if(dot(delta,delta)>.036) continue;
        if(recessed){
          if(dot(delta,delta)<size*size) discard;
        } else {
          vec3 axis=sign(centers[i])*step(vec3(.5),abs(centers[i]));
          vec3 shift=.044*(lampLocal-axis*dot(lampLocal,axis));
          shadow=max(shadow,1.-smoothstep(size*.72,size*1.19,length(delta+shift)));
        }
      }
      outgoingLight*=1.-shadow*.79;
      #include <opaque_fragment>
    `);
  };
  const recessed={value:false};
  const original=piece.mesh.children[0].material.onBeforeCompile;
  return (pieces,style)=>{
    if (!styles[style]) {
      const raised=style==='raised';
      const geometry=cap(raised),material=enamel(raised,keyDir);
      resources.add(geometry).add(material);
      styles[style]={geometry,material};
    }
    recessed.value=style==='recessed';
    for (const p of pieces) {
      Object.assign(p.dots,styles[style]);
      const body=p.normalBody || p.mesh.children[0].material;
      body.roughness=style==='classic' ? .49 : .32;
      body.onBeforeCompile=style==='classic' ? original : surface;
      body.needsUpdate=true;
    }
  };
}
