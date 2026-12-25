// One analytic sky shared by the backdrop, the ground reflection and the atmosphere.
uniform vec3 uSunDir;
uniform float uEclipse, uMoon, uDawn, uWhite;

const float SUN_R = .088;

vec3 sunFrame(vec3 d, out float ang, out vec2 q){
  vec3 r = normalize(cross(vec3(0, 1, 0), uSunDir)), u = cross(uSunDir, r);
  float c = dot(d, uSunDir);
  ang = acos(clamp(c, -1., 1.));
  q = vec2(dot(d, r), dot(d, u)) / max(c, .05);
  return r;
}

vec3 eclipseLight(vec3 d){
  float ang; vec2 q; sunFrame(d, ang, q);
  if (dot(d, uSunDir) < .2) return vec3(0);
  float r = length(q), a = atan(q.y, q.x);
  // the moon slides away and lets the sun through
  vec2 mo = vec2(.10, .055) * uMoon * 1.9;
  float moon = smoothstep(SUN_R * 1.012, SUN_R * .994, length(q - mo));
  float sun = smoothstep(SUN_R * .985, SUN_R * .955, r) * (1. - moon);
  float e = max(r - SUN_R, 0.);
  float rays = .62 + .38 * vnoise2(vec2(a * 3.2 + 40., 1.7)) + .22 * vnoise2(vec2(a * 9. + 11., 5.));
  float rim = exp(-e * 190.) * 3.4;
  float corona = (exp(-e * 24.) * .42 + exp(-e * 8.5) * .075) * rays;
  float out_ = (1. - moon);
  vec3 cold = vec3(.70, .84, 1.), warm = vec3(1., .90, .78);
  vec3 c = (rim + corona) * mix(cold, warm, uMoon * .6) * out_;
  c += sun * mix(vec3(9.), warm * 16., uMoon);
  return c * uEclipse * (1. - uWhite);
}

vec3 dawnSky(vec3 d){
  float h = max(d.y, 0.);
  float s = pow(max(dot(normalize(vec3(d.x, d.y * .35, d.z)), normalize(vec3(uSunDir.x, .02, uSunDir.z))), 0.), 3.);
  vec3 zen = vec3(.10, .135, .185), hor = vec3(.52, .57, .63), glow = vec3(1.02, .84, .68);
  vec3 c = mix(hor, zen, pow(min(h * 1.55, 1.), .62));
  c = mix(c, glow, s * exp(-h * 5.5) * .85);
  c += glow * pow(max(dot(d, uSunDir), 0.), 18.) * .55;
  return c;
}

vec3 whiteSky(vec3 d){
  float h = clamp(d.y, 0., 1.);
  return mix(vec3(1.02, 1.03, 1.045), vec3(.80, .825, .86), smoothstep(.0, .75, h));
}

vec3 skyColor(vec3 d){
  vec3 night = vec3(.0016, .0020, .0028) + vec3(.010, .014, .020) * exp(-abs(d.y) * 9.) * uEclipse;
  vec3 c = mix(night, dawnSky(d), uDawn * uDawn);
  c = mix(c, whiteSky(d), uWhite);
  return c + eclipseLight(d);
}
/** Sky without the disc, used as fog colour. */
vec3 airColor(vec3 d){
  vec3 night = vec3(.0016, .0020, .0028) + vec3(.010, .014, .020) * exp(-abs(d.y) * 9.) * uEclipse;
  return mix(mix(night, dawnSky(d), uDawn * uDawn), whiteSky(d), uWhite);
}
