/* LibreDWG 0.13.4, GPL-3.0-or-later; see bundled source/license. */
#include <dwg.h>
#include <stdio.h>
#include <string.h>
int vs_dxf_to_dwg(void) {
  Dwg_Data dwg;
  memset(&dwg,0,sizeof dwg);
  dwg.header.version=R_2000;
  remove("/output.dwg");
  int error=dxf_read_file("/input.dxf",&dwg);
  if(error) { dwg_free(&dwg); return error; }
  dwg.header.version=R_2000;
  error=dwg_write_file("/output.dwg",&dwg);
  dwg_free(&dwg);
  return error;
}
