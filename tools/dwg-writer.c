/* GPL-3.0-or-later: native LibreDWG document construction, no incomplete DXF import. */
#include <dwg.h>
#include <dwg_api.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>

int vs_dxf_to_dwg(void) {
  FILE *in=fopen("/geometry.txt","r");
  if(!in)return 101;
  Dwg_Data *dwg=dwg_new_Document(R_2000,0,0);
  if(!dwg){fclose(in);return 102;}
  dwg->header_vars.INSUNITS=4;
  char type[16],layer[128];
  int rc=0,count=0;
  while(fscanf(in,"%15s %127s",type,layer)==2){
    if(++count>100000){rc=103;break;}
    BITCODE_HV handle=0;
    for(unsigned i=0;i<dwg->num_objects;i++){
      Dwg_Object *obj=&dwg->object[i];
      if(obj->fixedtype==DWG_TYPE_LAYER&&obj->tio.object->tio.LAYER->name&&
         !strcmp(obj->tio.object->tio.LAYER->name,layer)){handle=obj->handle.value;break;}
    }
    if(!handle){
      Dwg_Object_LAYER *l=dwg_add_LAYER(dwg,layer);
      if(!l){rc=104;break;}
      handle=dwg->object[l->parent->objid].handle.value;
    }
    Dwg_Object *ms=dwg_model_space_object(dwg);
    if(!ms){rc=105;break;}
    Dwg_Object_BLOCK_HEADER *block=ms->tio.object->tio.BLOCK_HEADER;
    Dwg_Object_Entity *entity=NULL;
    if(!strcmp(type,"LINE")){
      dwg_point_3d a,b;
      if(fscanf(in,"%lf %lf %lf %lf %lf %lf",&a.x,&a.y,&a.z,&b.x,&b.y,&b.z)!=6){rc=106;break;}
      Dwg_Entity_LINE *e=dwg_add_LINE(block,&a,&b);if(e)entity=e->parent;
    }else if(!strcmp(type,"CIRCLE")){
      dwg_point_3d a;double radius;
      if(fscanf(in,"%lf %lf %lf %lf",&a.x,&a.y,&a.z,&radius)!=4||radius<=0){rc=107;break;}
      Dwg_Entity_CIRCLE *e=dwg_add_CIRCLE(block,&a,radius);if(e)entity=e->parent;
    }else if(!strcmp(type,"LWPOLYLINE")){
      int closed,n;double elevation;
      if(fscanf(in,"%d %lf %d",&closed,&elevation,&n)!=3||n<2||n>10000){rc=108;break;}
      dwg_point_2d *pts=calloc(n,sizeof(*pts));double *bulges=calloc(n,sizeof(*bulges));
      if(!pts||!bulges){free(pts);free(bulges);rc=109;break;}
      int has=0;
      for(int i=0;i<n;i++){if(fscanf(in,"%lf %lf %lf",&pts[i].x,&pts[i].y,&bulges[i])!=3){rc=110;break;}if(bulges[i]!=0)has=1;}
      if(!rc){
        Dwg_Entity_LWPOLYLINE *e=dwg_add_LWPOLYLINE(block,n,pts);
        if(e){entity=e->parent;if(closed)e->flag|=512;if(elevation!=0){e->elevation=elevation;e->flag|=8;}
          if(has){free(e->bulges);e->bulges=bulges;bulges=NULL;e->num_bulges=n;e->flag|=16;}}
      }
      free(pts);free(bulges);if(rc)break;
    }else{rc=111;break;}
    if(!entity){rc=112;break;}
    entity->layer=dwg_add_handleref(dwg,5,handle,NULL);
    if(!entity->layer){rc=113;break;}
  }
  fclose(in);
  if(!rc&&!count)rc=114;
  if(!rc){remove("/output.dwg");rc=dwg_write_file("/output.dwg",dwg);}
  dwg_free(dwg);free(dwg);
  return rc;
}
